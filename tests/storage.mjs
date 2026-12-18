import assert from 'node:assert/strict';

// Browser privacy settings may throw synchronously when opening IndexedDB.
Object.defineProperty(globalThis, 'indexedDB', {configurable:true, get(){throw Error('disabled')}});
const temporary = await import('../storage.mjs?disabled');
delete globalThis.indexedDB;
const doc={title:'Первый черновик'};
assert.equal(await temporary.putReport('first',doc),false);
doc.title='Второй';
const fallback=await temporary.listReports();
assert.equal(fallback.available,false);
assert.equal(fallback.reports[0].doc.title,'Первый черновик');

await temporary.deleteReport('first');
assert.equal((await temporary.listReports()).reports.length,0);

const disk = new Map();
let rejectWrite = false;
globalThis.indexedDB = {open(){
  const connection={result:{transaction(_name,mode){
    const tx={objectStore(){return {
      delete:key=>{ if (!rejectWrite) disk.delete(key); return {result:undefined}; },
      getAll:()=>({result:[...disk.values()]}),
      get:key=>({result:disk.get(key)}),
      put:record=>{
        if(!rejectWrite)disk.set(record.key,record);
        return {result:record.key};
      }
    }}};
    queueMicrotask(()=>rejectWrite && tx.writing ? tx.onabort() : tx.oncomplete());
    tx.writing=mode==='readwrite';
    return tx;
  }}};
  queueMicrotask(()=>connection.onsuccess());
  return connection;
}};
const store=await import('../storage.mjs?quota');
assert(await store.putReport('a',{title:'Original'}));
disk.set('a',{key:'a',doc:{title:'Changed elsewhere'}});
assert.equal((await store.getReport('a')).doc.title,'Changed elsewhere');
rejectWrite=true;
await assert.rejects(store.putReport('a',{title:'Modified'}));
await assert.rejects(store.putReport('b',{title:'New'}));
assert.deepEqual((await store.listReports()).reports.map(r=>r.doc.title).sort(),['Modified','New']);
await assert.rejects(store.deleteReport('a'));
assert.equal((await store.getReport('a')).doc.title,'Modified');
rejectWrite=false;
await store.deleteReport('b');
assert.equal(await store.getReport('b'),undefined);
assert(await store.putReport('a',{title:'Recovered'}));
assert.equal((await store.getReport('a')).doc.title,'Recovered');
delete globalThis.indexedDB;
await store.deleteReport('a');
assert.equal(disk.size,0);
