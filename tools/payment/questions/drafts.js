(() => {
  'use strict';
  let database;

  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('payment-question-drafts', 2);
      request.onupgradeneeded = (event) => {
        const db = request.result;
        db.createObjectStore('searches');
        if (event.oldVersion >= 1) return;
        db.createObjectStore('drafts', { keyPath: ['account', 'key'] }).createIndex('account', 'account');
        db.createObjectStore('files', { keyPath: ['account', 'draftKey', 'key'] });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(Error('Draft storage is blocked.'));
    }).catch((error) => {
      database = null;
      throw error;
    });
    return database;
  }

  async function run(store, mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = operation(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || Error('Draft storage was interrupted.'));
    });
  }

  window.PaymentQuestionDrafts = {
    searches: async (account) => (await run('searches', 'readonly', (store) => store.get(account))) || {},
    saveSearches: (account, values) => run('searches', 'readwrite', (store) => store.put(values, account)),
    list: (account) => run('drafts', 'readonly', (store) => store.index('account').getAll(account)),
    put: (draft) => run('drafts', 'readwrite', (store) => store.put(draft)),
    async addFile(account, draftKey, { key, file }) {
      // Keep screenshot bytes out of the small record written on every keystroke.
      const bytes = await file.arrayBuffer();
      return run('files', 'readwrite', (store) =>
        store.put({
          account,
          draftKey,
          key,
          bytes,
          name: file.name,
          type: file.type,
        })
      );
    },
    async getFile(account, draftKey, key) {
      const value = await run('files', 'readonly', (store) => store.get([account, draftKey, key]));
      return value && { key, file: new File([value.bytes], value.name, { type: value.type }) };
    },
    removeFile: (account, draftKey, key) =>
      run('files', 'readwrite', (store) => store.delete([account, draftKey, key])),
  };
})();
