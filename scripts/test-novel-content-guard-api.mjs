import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
const required = ['NOVEL_GUARD_TEST_URL', 'NOVEL_GUARD_TEST_ANON_KEY',
  'NOVEL_GUARD_TEST_EMAIL_A', 'NOVEL_GUARD_TEST_PASSWORD_A',
  'NOVEL_GUARD_TEST_EMAIL_B', 'NOVEL_GUARD_TEST_PASSWORD_B'];
if (env.NOVEL_GUARD_TEST_ALLOW_WRITES !== '1' || required.some(key => !env[key])) {
  console.log('SKIPPED: Configure two disposable accounts and opt in to a local Supabase instance.');
  process.exit(0);
}
const url = new URL(env.NOVEL_GUARD_TEST_URL);
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
  url.protocol === 'http:' && url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash,
'The suite writes fixtures. Use a disposable loopback Supabase instance.');

const newClient = () => createClient(url.origin, env.NOVEL_GUARD_TEST_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

async function signIn(label) {
  const client = newClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: env[`NOVEL_GUARD_TEST_EMAIL_${label}`], password: env[`NOVEL_GUARD_TEST_PASSWORD_${label}`],
  });
  assert.equal(error, null);
  return { client, id: data.user.id, bucket: client.storage.from('novels') };
}
const [a, a2, b] = await Promise.all([signIn('A'), signIn('A'), signIn('B')]);
assert.equal(a.id, a2.id);
assert.notEqual(a.id, b.id);
const id = `p0-api-${randomUUID()}`;

function snapshot(owner, labels) {
  const chapters = labels.map((content, order) => ({
    id: `${id}-${order}`, novelId: id, order, title: `Chapter ${order + 1}`, content,
  }));
  return versionFromChapters(owner, chapters);
}
function versionFromChapters(owner, chapters, deletions = []) {
  const bytes = gzipSync(JSON.stringify(deletions.length ? { format: 1, chapters, deletions } : chapters));
  const checksum = createHash('sha256').update(bytes).digest('hex');
  return { chapters, deletions, bytes, path: `${owner}/${id}.${randomUUID()}.${checksum}.json.gz` };
}
const create = { title: 'Guard API fixture', description: 'Description', cover: '', is_hidden: true, updated_at: 1000 };
const options = { upsert: false, contentType: 'application/gzip' };
const stage = async (device, version) => assert.equal((await device.bucket.upload(version.path, version.bytes, options)).error, null);
const call = (device, expected, version, time, metadata = null) => device.client.rpc('publish_novel_content', {
  p_novel_id: id, p_expected_path: expected?.content_path ?? null,
  p_expected_updated_at: expected?.content_updated_at ?? null, p_expected_count: expected?.chapter_count ?? null,
  p_new_path: version.path, p_new_updated_at: time, p_new_count: version.chapters.length, p_create: metadata,
});
const rows = response => {
  assert.equal(response.error, null);
  assert.ok(Array.isArray(response.data));
  return response.data;
};
const active = async () => {
  const { data, error } = await a.client.from('novels').select('*').eq('id', id).eq('user_id', a.id).single();
  assert.equal(error, null);
  return data;
};
const decoded = async (device, version) => {
  const { data, error } = await device.bucket.download(version.path);
  assert.equal(error, null);
  const bytes = Buffer.from(await data.arrayBuffer());
  assert.deepEqual(bytes, version.bytes);
  const payload = JSON.parse(gunzipSync(bytes));
  assert.deepEqual(payload.chapters ?? payload, version.chapters);
  assert.deepEqual(payload.deletions ?? [], version.deletions);
};
const samePointer = (actual, expected) => {
  for (const key of ['id', 'content_path', 'content_updated_at', 'chapter_count']) {
    assert.equal(actual[key], expected[key], key);
  }
};

const first = snapshot(a.id, ['Original']);
const otherInitial = snapshot(a.id, ['Other creator']);
const signed = await a.bucket.createSignedUploadUrl(first.path, { upsert: true });
await Promise.all([stage(a, first), stage(a2, otherInitial)]);
const creation = (await Promise.all([call(a, null, first, 1000, create), call(a2, null, otherInitial, 1001, create)])).map(rows);
assert.deepEqual(creation.map(result => result.length).sort(), [0, 1]);
const initial = creation.flat()[0];
const initialVersion = [first, otherInitial].find(version => version.path === initial.content_path);
samePointer(await active(), initial);
await decoded(a, initialVersion);
if (!signed.error) {
  const replay = await a.bucket.uploadToSignedUrl(first.path, signed.data.token, otherInitial.bytes, options);
  assert.ok(replay.error, 'Previously minted signed upload must not replace an existing object');
}
await decoded(a, first);
console.log('PASS concurrent creation, storage bytes and pointer');

const nextA = snapshot(a.id, [initialVersion.chapters[0].content, 'Added by A']);
const nextB = snapshot(a.id, ['Edited by B']);
await Promise.all([stage(a, nextA), stage(a2, nextB)]);
const competing = (await Promise.all([call(a, initial, nextA, 1100), call(a2, initial, nextB, 1101)])).map(rows);
assert.deepEqual(competing.map(result => result.length).sort(), [0, 1]);
const winner = competing.flat()[0];
const winnerVersion = [nextA, nextB].find(version => version.path === winner.content_path);
samePointer(await active(), winner);
await decoded(a, winnerVersion);
const retry = snapshot(a.id, ['Edited by B', 'Added by A']);
await stage(a, retry);
assert.equal(rows(await call(a, initial, retry, 1200)).length, 0);
samePointer(await active(), winner);
const [published] = rows(await call(a, winner, retry, 1200));
samePointer(await active(), published);
await Promise.all([decoded(a, retry), decoded(a, initialVersion), decoded(a, winnerVersion)]);
console.log('PASS concurrent CAS, stale CAS, retry and immutable history');

const missing = snapshot(a.id, ['Missing']);
const foreign = snapshot(b.id, ['Foreign']);
await stage(b, foreign);
assert.ok((await call(a, published, missing, 1300)).error);
assert.ok((await call(a, published, foreign, 1300)).error);
assert.ok((await call(a, published, initialVersion, 1300)).error);
assert.equal(rows(await call(b, published, foreign, 1300)).length, 0);
assert.ok((await call({ client: newClient() }, published, retry, 1300)).error);
assert.ok((await b.bucket.download(retry.path)).error);
assert.ok((await b.bucket.upload(missing.path, missing.bytes, options)).error);
assert.ok((await a.bucket.upload(`${a.id}/${id}.json.gz`, first.bytes, options)).error);
assert.ok((await a.bucket.upload(retry.path, first.bytes, { ...options, upsert: true })).error);
const removal = await a.bucket.remove([retry.path, initialVersion.path]);
assert.ok(removal.error || removal.data?.length === 0);
for (const update of [{ content_path: initialVersion.path }, { chapter_count: 1 }, { content_updated_at: 9999 }]) {
  assert.ok((await a.client.from('novels').update(update).eq('user_id', a.id).eq('id', id).select('id')).error);
}
const crossUpdate = await b.client.from('novels').update({ title: 'Cross-account write' }).eq('user_id', a.id).eq('id', id).select('id');
assert.ok(crossUpdate.error || crossUpdate.data?.length === 0);
const crossRead = await b.client.from('novels').select('id').eq('user_id', a.id).eq('id', id);
assert.ok(crossRead.error || crossRead.data?.length === 0);
const rejectedInsert = await a.client.from('novels').insert({
  ...create, user_id: a.id, id: `${id}-direct`, content_path: retry.path, content_updated_at: 1300,
  chapter_count: retry.chapters.length,
}).select('id');
assert.ok(rejectedInsert.error);
samePointer(await active(), published);
await Promise.all([decoded(a, retry), decoded(a, initialVersion)]);
console.log('PASS old writes, anonymous RPC, cross-account access, missing files and failed publication');

const [target] = retry.chapters;
const fingerprint = createHash('sha256')
  .update(JSON.stringify([target.id, target.title, target.content, target.updatedAt ?? null])).digest('hex');
const deletion = versionFromChapters(a.id, retry.chapters.slice(1), [[target.id, fingerprint]]);
const edition = versionFromChapters(a.id, [{ ...target, content: 'Concurrent edit' }, ...retry.chapters.slice(1)]);
await Promise.all([stage(a, deletion), stage(a2, edition)]);
const editDelete = (await Promise.all([call(a, published, deletion, 1310), call(a2, published, edition, 1311)])).map(rows);
assert.deepEqual(editDelete.map(result => result.length).sort(), [0, 1]);
const settled = editDelete.flat()[0];
const settledVersion = [deletion, edition].find(version => version.path === settled.content_path);
samePointer(await active(), settled);
await Promise.all([decoded(a, settledVersion), decoded(a, deletion), decoded(a, edition)]);
console.log('PASS concurrent edit/delete publishes one verified pointer and retains both object versions');

const legitimate = await a.client.from('novels').update({
  title: 'Renamed', description: 'Updated description', cover: 'updated cover', is_hidden: false, updated_at: 1400,
}).eq('user_id', a.id).eq('id', id).select('*').single();
assert.equal(legitimate.error, null);
samePointer(legitimate.data, settled);
assert.equal(legitimate.data.title, 'Renamed');
assert.equal(legitimate.data.description, 'Updated description');
assert.equal(legitimate.data.cover, 'updated cover');
assert.equal(legitimate.data.is_hidden, false);
const soft = await a.client.from('novels').update({ deleted_at: 1500 }).eq('user_id', a.id).eq('id', id).select('deleted_at').single();
assert.equal(soft.error, null);
assert.equal(soft.data.deleted_at, 1500);
const afterDelete = snapshot(a.id, ['Must not revive deleted novel']);
await stage(a, afterDelete);
assert.equal(rows(await call(a, settled, afterDelete, 1600)).length, 0);
await decoded(a, settledVersion);
console.log('PASS ordinary metadata, visibility, soft delete and rejection of publication after delete');

if (env.NOVEL_GUARD_TEST_LEGACY_ID) {
  const legacy = await a.client.from('novels').select('content_path').eq('user_id', a.id)
    .eq('id', env.NOVEL_GUARD_TEST_LEGACY_ID).single();
  assert.equal(legacy.error, null);
  assert.ok(legacy.data?.content_path);
  const { data, error } = await a.bucket.download(legacy.data.content_path);
  assert.equal(error, null);
  assert.ok(data.size > 0);
  assert.ok((await a.bucket.upload(legacy.data.content_path, first.bytes, { ...options, upsert: true })).error);
  console.log('PASS legacy path remains readable and immutable');
} else {
  console.log('SKIPPED legacy object on real API: seed a disposable legacy fixture first.');
}
console.log('Fixtures retained in the disposable project.');
