const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const SERVICE_ACCOUNT_PATH =
  process.env.FIREBASE_SERVICE_ACCOUNT ||
  'C:\\Users\\bipla\\Downloads\\serviceAccountKey.json';

if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) {
  console.error(`Service account key not found at: ${SERVICE_ACCOUNT_PATH}`);
  process.exit(1);
}

const serviceAccount = require(SERVICE_ACCOUNT_PATH);

initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();

/**
 * Firestore forbids nested arrays (array inside array), so convert each
 * table row array `["UR", "146.18"]` into `{ cells: ["UR", "146.18"] }`.
 */
function transformForFirestore(item) {
  const tables = Array.isArray(item.tables)
    ? item.tables.map((tbl) => ({
        ...tbl,
        headers: Array.isArray(tbl.headers) ? tbl.headers : [],
        rows: Array.isArray(tbl.rows)
          ? tbl.rows.map((row) =>
              Array.isArray(row)
                ? { cells: row.map((cell) => (cell == null ? '' : String(cell))) }
                : row
            )
          : []
      }))
    : [];

  return {
    ...item,
    tables,
    updatedAt: FieldValue.serverTimestamp()
  };
}

async function seedResultAdmit() {
  const dataPath = path.join(__dirname, '..', 'data', 'result-admit.json');
  const raw = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const items = Array.isArray(raw.items) ? raw.items : [];

  if (items.length === 0) {
    console.log('No items found in data/result-admit.json.');
    process.exit(0);
  }

  console.log(`Seeding ${items.length} documents into Firestore 'result_admit'...`);

  const batch = db.batch();
  for (const item of items) {
    if (!item.id) {
      console.warn('Skipping item without id:', item.title);
      continue;
    }
    const docRef = db.collection('result_admit').doc(String(item.id));
    batch.set(docRef, transformForFirestore(item), { merge: true });
  }

  await batch.commit();
  console.log(`Successfully seeded ${items.length} documents into 'result_admit'.`);
  process.exit(0);
}

seedResultAdmit().catch((err) => {
  console.error('Failed to seed result_admit:', err);
  process.exit(1);
});
