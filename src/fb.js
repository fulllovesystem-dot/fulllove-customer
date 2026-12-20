// 爱满天下 · 妈妈入住簿 — Firebase layer
// The app was first built for Claude's artifact runtime (window.claude.use('db') / ('downloads')).
// This file gives it the same small API on top of Firebase (Auth + Firestore), plus FLAuth for staff login.
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, setPersistence, browserLocalPersistence,
} from "firebase/auth";
import {
  getFirestore, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, onSnapshot, writeBatch,
} from "firebase/firestore";
import { firebaseConfig } from "./config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});

// Collections anyone may read before signing in (the login screen needs the staff names).
const PUBLIC = new Set(["roster", "meta"]);
const clean = (d) => JSON.parse(JSON.stringify(d ?? {})); // drops undefined, like the old store
const mapErr = (e) => {
  if (e && (e.code === "permission-denied" || e.code === "unauthenticated")) {
    const x = new Error(e.message); x.code = "invalid_argument"; x.fsCode = e.code; return x;
  }
  return e;
};
const wrapWrite = (p) => p.catch((e) => { throw mapErr(e); });

// ---------- live listeners that wait for sign-in ----------
let authed = false, authUid = null, authReady = false;
const subs = new Set();
function attach(s) {
  if (s.unsub) return;
  if (!s.public && !authed) return;
  s.unsub = s.make((e) => {
    s.unsub && s.unsub(); s.unsub = null;
    // Just after sign-in (e.g. first admin being created) the staff record may not exist yet:
    // retry a few times quietly before reporting the error.
    if (e && e.code === "permission-denied" && authed && (s.tries = (s.tries || 0) + 1) <= 6) {
      clearTimeout(s.t); s.t = setTimeout(() => attach(s), 1500 * s.tries); return;
    }
    if (s.err) s.err(mapErr(e));
  });
}
function detach(s) { clearTimeout(s.t); s.tries = 0; if (s.unsub) { s.unsub(); s.unsub = null; } }
function listen(isPublic, make, err) {
  const s = { public: isPublic, make, err, unsub: null };
  subs.add(s); attach(s);
  return () => { detach(s); subs.delete(s); };
}

const snapDoc = (d) => ({ id: d.id, exists: d.exists(), data: () => d.data() });
function docRef(path) {
  const parts = path.split("/");
  const r = doc(fs, path);
  const isPublic = PUBLIC.has(parts[0]);
  return {
    id: r.id, path,
    get: async () => snapDoc(await getDoc(r)),
    set: (d) => wrapWrite(setDoc(r, clean(d))),
    update: (d) => wrapWrite(updateDoc(r, clean(d))),
    delete: () => wrapWrite(deleteDoc(r)),
    onSnapshot: (cb, err) => listen(isPublic, (onErr) => onSnapshot(r, (d) => cb(snapDoc(d)), onErr), err),
    collection: (c) => colRef(path + "/" + c),
  };
}
function colRef(path) {
  const c = collection(fs, path);
  const isPublic = PUBLIC.has(path.split("/")[0]);
  return {
    path,
    doc: (id) => docRef(path + "/" + (id || doc(c).id)),
    add: async (d) => { const r = await wrapWrite(addDoc(c, clean(d))); return docRef(path + "/" + r.id); },
    onSnapshot: (cb, err) => listen(isPublic, (onErr) => onSnapshot(c, (q) => {
      const docs = q.docs.map(snapDoc);
      cb({ docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) });
    }, onErr), err),
  };
}
const dbApi = {
  collection: colRef,
  doc: docRef,
  // import helper: many documents, 400 per batch
  async importAll(collections, onProgress) {
    const all = [];
    for (const [c, docs] of Object.entries(collections)) for (const [id, d] of Object.entries(docs)) all.push([c, id, d]);
    let done = 0;
    for (let i = 0; i < all.length; i += 400) {
      const b = writeBatch(fs);
      all.slice(i, i + 400).forEach(([c, id, d]) => b.set(doc(fs, c, id), clean(d)));
      await wrapWrite(b.commit());
      done = Math.min(all.length, i + 400); onProgress && onProgress(done, all.length);
    }
    return all.length;
  },
};

// ---------- downloads: an ordinary browser download ----------
const downloadsApi = {
  async save({ filename, data }) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename || "download"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return { status: "saved" };
  },
};

// ---------- staff login (name + PIN → internal email + password) ----------
const newEmail = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + "@fulllove-mothers.app";
const authListeners = new Set();
onAuthStateChanged(auth, (u) => {
  authed = !!u; authUid = u ? u.uid : null; authReady = true;
  subs.forEach((s) => (authed || s.public ? attach(s) : detach(s)));
  authListeners.forEach((f) => { try { f(authUid); } catch (e) {} });
});
async function createSeparate(email, password) {
  const tmp = initializeApp(firebaseConfig, "tmp-" + Date.now());
  try {
    const a = getAuth(tmp);
    const cred = await createUserWithEmailAndPassword(a, email, password);
    await signOut(a);
    return cred.user.uid;
  } finally { await deleteApp(tmp); }
}
window.FLAuth = {
  newEmail,
  uid: () => authUid,
  ready: () => authReady,
  onChange(f) { authListeners.add(f); if (authReady) f(authUid); return () => authListeners.delete(f); },
  async signIn(email, password) { await signInWithEmailAndPassword(auth, email, password); return auth.currentUser.uid; },
  async createSelf(email, password) { const c = await createUserWithEmailAndPassword(auth, email, password); return c.user.uid; },
  createSeparate,
  signOut: () => signOut(auth),
};

window.__flResolve && window.__flResolve({
  use: async (name) => (name === "db" ? dbApi : name === "downloads" ? downloadsApi : null),
});
