import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, getDocs, doc, getDoc, query, orderBy, where, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAh1dbSY0lLbYAZSzfPPpTlru3OmeZ3p_E",
  authDomain: "newjobupdates-c234a.firebaseapp.com",
  projectId: "newjobupdates-c234a",
  storageBucket: "newjobupdates-c234a.firebasestorage.app",
  messagingSenderId: "275056131922",
  appId: "1:275056131922:web:2b44bb31cf42e3897c448b"
};

// Initialize or retrieve Firebase app
let app;
if (getApps().length === 0) {
  app = initializeApp(firebaseConfig);
} else {
  app = getApp();
}

const db = getFirestore(app);

export async function fetchJobs() {
  try {
    const jobsCol = collection(db, 'job_notifications');
    const q = query(jobsCol, orderBy('createdAt', 'desc')); 
    const querySnapshot = await getDocs(q);
    
    const items = [];
    querySnapshot.forEach(document => {
      // Map doc.id to both 'id' and 'uid' to support existing UI templates
      items.push({ id: document.id, uid: document.id, ...document.data() });
    });
    
    // Sort jobs by most number of vacancies
    items.sort((a, b) => {
      const getVacancies = (str) => {
        if (!str) return 0;
        const match = str.replace(/,/g, '').match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };
      
      const countA = getVacancies(a.posts);
      const countB = getVacancies(b.posts);
      
      return countB - countA;
    });

    return items;
  } catch (error) {
    console.error("❌ Error fetching jobs from Firestore:", error);
    throw error;
  }
}

export async function fetchJobById(id) {
  try {
    // Strip legacy prefixes if the user navigated via old links
    const cleanId = (id || '').replace(/^job-/, '').replace(/^scholar-/, '');
    const docRef = doc(db, 'job_notifications', cleanId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() };
    }
    return null;
  } catch (error) {
    console.error("❌ Error fetching job by ID:", error);
    throw error;
  }
}

function normalizeResultAdmitDoc(raw, idFallback = '') {
  if (!raw) return null;
  let tables = raw.tables;
  if (typeof tables === 'string') {
    try { tables = JSON.parse(tables); } catch (e) { tables = []; }
  }
  const normalizedTables = Array.isArray(tables)
    ? tables.map(tbl => ({
        ...tbl,
        headers: Array.isArray(tbl.headers) ? tbl.headers : [],
        rows: Array.isArray(tbl.rows)
          ? tbl.rows.map(row => (Array.isArray(row) ? row : (row && Array.isArray(row.cells) ? row.cells : [])))
          : []
      }))
    : [];

  return {
    ...raw,
    id: String(raw.id || idFallback || ''),
    tables: normalizedTables
  };
}

async function fetchStaticResultAdmitFallback() {
  const res = await fetch('/data/result-admit.json');
  if (!res.ok) throw new Error('Failed to load result-admit data');
  const json = await res.json();
  return (json.items || []).map(item => normalizeResultAdmitDoc(item, item.id)).filter(Boolean);
}

export async function fetchResultAdmitData() {
  try {
    const colRef = collection(db, 'result_admit');
    const querySnapshot = await getDocs(colRef);

    const items = [];
    querySnapshot.forEach(document => {
      const normalized = normalizeResultAdmitDoc({ id: document.id, ...document.data() }, document.id);
      if (normalized) items.push(normalized);
    });

    if (items.length > 0) {
      items.sort((a, b) => {
        const tA = new Date(a.date || 0).getTime() || 0;
        const tB = new Date(b.date || 0).getTime() || 0;
        return tB - tA;
      });
      return items;
    }
  } catch (error) {
    console.warn("⚠️ Falling back to static result-admit.json:", error);
  }

  return fetchStaticResultAdmitFallback();
}

export async function fetchResultAdmitById(id) {
  const cleanId = String(id || '').replace(/^res-/, '');
  if (!cleanId) return { item: null, related: [] };

  try {
    const docRef = doc(db, 'result_admit', cleanId);
    const docSnap = await getDoc(docRef);

    if (docSnap.exists()) {
      const item = normalizeResultAdmitDoc({ id: docSnap.id, ...docSnap.data() }, docSnap.id);
      let related = [];

      if (item && item.exam_series) {
        const relQuery = query(
          collection(db, 'result_admit'),
          where('exam_series', '==', item.exam_series)
        );
        const relSnap = await getDocs(relQuery);
        relSnap.forEach(relDoc => {
          if (String(relDoc.id) !== cleanId) {
            const normalizedRel = normalizeResultAdmitDoc({ id: relDoc.id, ...relDoc.data() }, relDoc.id);
            if (normalizedRel) related.push(normalizedRel);
          }
        });
      }

      return { item, related };
    }
  } catch (error) {
    console.warn("⚠️ Falling back to static result-admit.json for detail lookup:", error);
  }

  try {
    const items = await fetchStaticResultAdmitFallback();
    const item = items.find(entry => String(entry.id) === cleanId) || null;
    if (!item) return { item: null, related: [], allItems: items };

    const related = item.exam_series
      ? items.filter(entry => entry.exam_series === item.exam_series && String(entry.id) !== cleanId)
      : [];

    return { item, related, allItems: items };
  } catch (error) {
    console.error("❌ Error fetching result/admit by ID:", error);
    throw error;
  }
}

export async function addSubscriber(email) {
  try {
    await addDoc(collection(db, 'subscribers'), {
      email: email,
      subscribedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error saving subscriber:', error);
    throw error;
  }
}

export async function addContactMessage(name, email, message) {
  try {
    await addDoc(collection(db, 'contact_messages'), {
      name,
      email,
      message,
      createdAt: serverTimestamp()
    });
  } catch (error) {
    console.error("Error submitting contact form:", error);
    throw error;
  }
}
