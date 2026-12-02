/* Browser-only Firebase test double. All data and writes live in memory. This is
   an integration fixture, not a replacement for the separate rules emulator. */
function installMockFirebase(seed) {
  const copy = value => value === undefined ? null : JSON.parse(JSON.stringify(value));
  let tree = copy(seed.tree), pushId = 0;
  const listeners = new Set(), authListeners = new Set(), writes = [];
  const parts = path => String(path || '').split('/').filter(Boolean);
  const normalized = path => parts(path).join('/');
  const valueAt = path => parts(path).reduce((value, key) => value == null ? null : value[key], tree) ?? null;
  const pathSet = (path, value) => {
    const names = parts(path); if (!names.length) { tree = copy(value) || {}; return; }
    let at = tree;
    for (const name of names.slice(0, -1)) { if (!at[name] || typeof at[name] !== 'object') at[name] = {}; at = at[name]; }
    if (value == null) delete at[names.at(-1)]; else at[names.at(-1)] = copy(value);
  };
  const permitted = path => {
    if (path.startsWith('.info/')) return true;
    const user = auth.currentUser;
    if (!user) return false;
    if (path === 'safwat/users/' + user.uid || path === 'safwat/pendingUsers/' + user.uid) return true;
    const rec = valueAt('safwat/users/' + user.uid);
    return !!rec && ['viewer','editor','admin'].includes(rec.role) && !rec.disabled && user.emailVerified;
  };
  function snapshot(path, explicit) {
    const value = arguments.length > 1 ? copy(explicit) : copy(valueAt(path));
    return {
      key: parts(path).at(-1) || null,
      ref: new Ref(path),
      val: () => copy(value),
      exists: () => value != null,
      numChildren: () => value && typeof value === 'object' ? Object.keys(value).length : 0,
      hasChild: child => parts(child).reduce((v,k) => v?.[k], value) != null,
      child: child => snapshot(normalized(path + '/' + child), parts(child).reduce((v,k) => v?.[k], value)),
      forEach: callback => {
        for (const [key, item] of Object.entries(value || {})) if (callback(snapshot(normalized(path + '/' + key), item)) === true) return true;
        return false;
      }
    };
  }
  function readError() { const error = new Error('Synthetic Firebase permission denied'); error.code = 'PERMISSION_DENIED'; return error; }
  function notify(changed) {
    for (const listener of [...listeners]) {
      if (!(listener.path === changed || changed.startsWith(listener.path + '/') || listener.path.startsWith(changed + '/'))) continue;
      queueMicrotask(() => {
        if (!listeners.has(listener)) return;
        if (!permitted(listener.path)) { listener.error?.(readError()); return; }
        if (listener.type === 'value') listener.callback(snapshot(listener.path));
      });
    }
  }
  class Ref {
    constructor(path, query) { this.path = normalized(path); this.key = parts(this.path).at(-1) || null; this.query = query || {}; }
    get parent() { return this.path ? new Ref(parts(this.path).slice(0,-1).join('/')) : null; }
    get root() { return new Ref(''); }
    child(path) { return new Ref(this.path + '/' + path); }
    toString() { return 'https://synthetic-firebase.invalid/' + this.path; }
    _snapshot() {
      let value = valueAt(this.path);
      if (this.query.order && this.query.equal !== undefined && value) value = Object.fromEntries(Object.entries(value).filter(([, row]) => row?.[this.query.order] === this.query.equal));
      return snapshot(this.path, value);
    }
    async once(type, callback) {
      if (!permitted(this.path)) throw readError();
      const snap = this._snapshot(); if (callback) callback(snap); return snap;
    }
    get() { return this.once('value'); }
    on(type, callback, error) {
      const listener = { path: this.path, type, callback, error }; listeners.add(listener);
      queueMicrotask(() => {
        if (!listeners.has(listener)) return;
        if (!permitted(this.path)) { error?.(readError()); return; }
        if (type === 'value') callback(this._snapshot());
        else if (type === 'child_added') this._snapshot().forEach(snap => callback(snap));
      });
      return callback;
    }
    off(type, callback) { for (const listener of listeners) if (listener.path === this.path && (!type || listener.type === type) && (!callback || listener.callback === callback)) listeners.delete(listener); }
    async set(value, callback) {
      if (!permitted(this.path)) throw readError();
      writes.push({ method: 'set', path: this.path }); pathSet(this.path, value); notify(this.path); callback?.(null);
    }
    async update(updates, callback) {
      if (!permitted(this.path)) throw readError();
      writes.push({ method: 'update', path: this.path });
      for (const [path, value] of Object.entries(updates || {})) { const full = normalized(this.path + '/' + path); pathSet(full, value); notify(full); }
      callback?.(null);
    }
    remove(callback) { return this.set(null, callback); }
    push(value) { const ref = this.child('synthetic-push-' + (++pushId)); if (value !== undefined) ref.set(value); return ref; }
    async transaction(update, complete) {
      if (!permitted(this.path)) throw readError();
      const value = update(copy(valueAt(this.path))), committed = value !== undefined;
      if (committed) { writes.push({ method: 'transaction', path: this.path }); pathSet(this.path, value); notify(this.path); }
      const snap = this._snapshot(); complete?.(null, committed, snap); return { committed, snapshot: snap };
    }
    onDisconnect() { return { remove: async () => {}, cancel: async () => {}, set: async () => {}, update: async () => {} }; }
    orderByChild(order) { return new Ref(this.path, { ...this.query, order }); }
    orderByKey() { return this; }
    equalTo(equal) { return new Ref(this.path, { ...this.query, equal }); }
    limitToFirst() { return this; }
    limitToLast() { return this; }
  }
  const user = {
    uid: seed.uid, email: seed.email, displayName: seed.displayName, emailVerified: true, isAnonymous: false,
    providerData: [{ providerId: 'password', uid: seed.email }],
    async reload() {}, async getIdToken() { return 'synthetic-test-token'; }, async getIdTokenResult() { return { token: 'synthetic-test-token', claims: {} }; },
    async sendEmailVerification() {}, async updateProfile(update) { Object.assign(this, update); }
  };
  function notifyAuth() {
    for (const callback of [...authListeners]) queueMicrotask(() => callback(auth.currentUser));
  }
  const auth = {
    currentUser: null,
    async setPersistence() {}, useDeviceLanguage() {},
    onAuthStateChanged(callback) { authListeners.add(callback); queueMicrotask(() => callback(this.currentUser)); return () => authListeners.delete(callback); },
    onIdTokenChanged(callback) { return this.onAuthStateChanged(callback); },
    async signInWithEmailAndPassword(email) { if (email !== seed.email) throw new Error('Use the synthetic fixture account'); this.currentUser = user; notifyAuth(); return { user }; },
    async signOut() { this.currentUser = null; notifyAuth(); },
    async sendPasswordResetEmail() {},
    async createUserWithEmailAndPassword() { throw new Error('Account creation is covered by the isolated auth suite'); }
  };
  const database = { ref: path => new Ref(path), refFromURL: url => new Ref(new URL(url).pathname), goOffline() {}, goOnline() {} };
  const authFn = () => auth; authFn.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session', NONE: 'none' } };
  const dbFn = () => database; dbFn.ServerValue = { TIMESTAMP: { '.sv': 'timestamp' } };
  const app = { name: '[DEFAULT]', options: { projectId: 'demo-safwat-full-app', databaseURL: 'https://synthetic-firebase.invalid' }, auth: authFn, database: dbFn };
  window.firebase = { apps: [app], app: () => app, initializeApp: () => app, auth: authFn, database: dbFn, SDK_VERSION: 'test-double' };
  window.__safwatMock = { signIn: () => auth.signInWithEmailAndPassword(seed.email), signOut: () => auth.signOut(), read: path => copy(valueAt(path)), seed: (path, value) => { pathSet(path, value); notify(normalized(path)); }, writes, auth };
}
module.exports = { installMockFirebase };
