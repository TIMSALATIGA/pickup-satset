import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';

const PROJECT_ID = 'demo-jne-salatiga-security-test';
const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');

let testEnv: RulesTestEnvironment;

function tsNow() {
  return firebase.firestore.Timestamp.now();
}

function serverTs() {
  return firebase.firestore.FieldValue.serverTimestamp();
}

async function seedFixtureData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();

    const staffUsers: Array<{
      uid: string;
      email: string;
      displayName: string;
      role: string;
      phone: string;
    }> = [
      {
        uid: 'super_1',
        email: 'jnesala3@gmail.com',
        displayName: 'Control Tower Lead',
        role: 'superadmin',
        phone: '08112900001',
      },
      {
        uid: 'admin_1',
        email: 'admin.salatiga@gmail.com',
        displayName: 'Hendra Admin',
        role: 'admin',
        phone: '081226011106',
      },
      {
        uid: 'atasan_1',
        email: 'atasan.salatiga@gmail.com',
        displayName: 'Agus Branch Head',
        role: 'atasan',
        phone: '081226011107',
      },
      {
        uid: 'cs_1',
        email: 'cs.pagi@dispatcher.jnesalatiga.local',
        displayName: 'Siti Dispatcher',
        role: 'cs',
        phone: '081226011105',
      },
      {
        uid: 'kurir_1',
        email: 'kurir.andi@gmail.com',
        displayName: 'Andi Rider',
        role: 'kurir',
        phone: '081226011101',
      },
      {
        uid: 'kurir_2',
        email: 'driver.dimas@gmail.com',
        displayName: 'Dimas Driver',
        role: 'driver',
        phone: '081226011103',
      },
    ];

    for (const u of staffUsers) {
      await db.collection('users').doc(u.uid).set({
        uid: u.uid,
        email: u.email,
        displayName: u.displayName,
        phone: u.phone,
        role: u.role,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      });
    }

    await db.collection('pickups').doc('p1').set({
      ticketCode: 'SLG-20261208-101',
      customerName: 'Toko Batik Salatiga',
      customerPhone: '081234567890',
      address: 'Jl. Diponegoro No. 12, Sidorejo',
      district: 'Sidorejo',
      lat: -7.3195,
      lng: 110.4968,
      packageCount: 3,
      estimatedWeightKg: 4.5,
      status: 'arrived',
      assignedCourierId: 'kurir_1',
      assignedCourierName: 'Andi Rider',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      reassignmentCount: 0,
      dateKey: '2026-12-08',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await db.collection('pickups').doc('p1').collection('logs').doc('log_1').set({
      action: 'created',
      actorId: 'cs_1',
      actorName: 'Siti Dispatcher',
      actorRole: 'cs',
      note: 'Order pickup dibuat oleh CS.',
      timestamp: now,
    });

    await db.collection('pickups').doc('p2').set({
      ticketCode: 'SLG-20261208-102',
      customerName: 'Warung Kopi Tingkir',
      customerPhone: '081298765432',
      address: 'Jl. Jenderal Sudirman No. 99, Tingkir',
      district: 'Tingkir',
      lat: -7.3396,
      lng: 110.5224,
      packageCount: 1,
      estimatedWeightKg: 2,
      status: 'failed',
      failureReason: 'Toko / Rumah Tutup',
      assignedCourierId: 'kurir_2',
      assignedCourierName: 'Dimas Driver',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      reassignmentCount: 0,
      dateKey: '2026-12-08',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await db.collection('pickup_proofs').doc('proof_p1').set({
      pickupId: 'p1',
      ticketCode: 'SLG-20261208-101',
      uploadedById: 'kurir_1',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/',
      createdAt: now,
    });

    await db.collection('pickup_proofs').doc('proof_p2').set({
      pickupId: 'p2',
      ticketCode: 'SLG-20261208-102',
      uploadedById: 'kurir_2',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/',
      createdAt: now,
    });

    await db.collection('pickups').doc('p_admin').set({
      ticketCode: 'SLG-20261208-103',
      customerName: 'Outlet Kue Tingkir',
      customerPhone: '081311223344',
      address: 'Jl. Argoboga No. 7, Sidomukti',
      district: 'Sidomukti',
      lat: -7.3348,
      lng: 110.4932,
      packageCount: 2,
      estimatedWeightKg: 3,
      status: 'arrived',
      assignedCourierId: 'admin_1',
      assignedCourierName: 'Hendra Admin',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      reassignmentCount: 0,
      dateKey: '2026-12-08',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await db.collection('pickup_proofs').doc('proof_p_admin').set({
      pickupId: 'p_admin',
      ticketCode: 'SLG-20261208-103',
      uploadedById: 'admin_1',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/',
      createdAt: now,
    });
  });
}

function authedDb(uid: string, email: string, isPassword = false) {
  return testEnv
    .authenticatedContext(uid, {
      email,
      email_verified: !isPassword,
      firebase: {
        sign_in_provider: isPassword ? 'password' : 'google.com',
      },
    })
    .firestore();
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(RULES_PATH, 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedFixtureData();
});

after(async () => {
  await testEnv.cleanup();
});

test('1. Assigned courier completes pickup with valid linked proof -> ALLOWED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');
  await assertSucceeds(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      proofNote: 'Paket diterima aman',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('2. Unassigned courier attempts to complete another courier pickup -> DENIED', async () => {
  const db = authedDb('kurir_2', 'driver.dimas@gmail.com');
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      proofNote: 'Coba ambil alih',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('3. CS (Pickup Dispatcher) attempts to set status picked_up -> DENIED', async () => {
  const db = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('4. Branch Head (atasan) attempts to set status picked_up -> DENIED', async () => {
  const db = authedDb('atasan_1', 'atasan.salatiga@gmail.com');
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('5. Hub & Traffic Admin attempts to set status picked_up directly or via correction -> DENIED', async () => {
  const db = authedDb('admin_1', 'admin.salatiga@gmail.com');
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  const batch = db.batch();
  batch.update(db.collection('pickups').doc('p1'), {
    status: 'picked_up',
    lastCorrectionId: 'cor_illegal',
    updatedAt: serverTs(),
  });
  batch.set(db.collection('pickups').doc('p1').collection('logs').doc('cor_illegal'), {
    action: 'status_corrected',
    actorId: 'admin_1',
    actorName: 'Hendra Admin',
    actorRole: 'admin',
    fromStatus: 'arrived',
    toStatus: 'picked_up',
    reason: 'Mencoba bypass picked_up',
    note: 'Bypass',
    timestamp: serverTs(),
  });
  await assertFails(batch.commit());
});

test('6. Superadmin attempts to set status picked_up -> DENIED', async () => {
  const db = authedDb('super_1', 'jnesala3@gmail.com');
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p1',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('7. Assigned courier attempts picked_up without valid proof photo -> DENIED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');

  // Missing proofPhotoUrl
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Non-existent proof document
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://missing_proof',
      proofNote: 'Foto palsu',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Mismatched proof belonging to pickup p2
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p2',
      proofNote: 'Foto pickup lain',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('8. Courier attempts to read or modify another courier pickup -> DENIED', async () => {
  const db = authedDb('kurir_2', 'driver.dimas@gmail.com');
  await assertFails(db.collection('pickups').doc('p1').get());
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'on_the_way',
      updatedAt: serverTs(),
    })
  );
});

test('9. Regular user attempts role self-escalation -> DENIED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');
  await assertFails(
    db.collection('users').doc('kurir_1').update({
      role: 'superadmin',
      updatedAt: serverTs(),
    })
  );
});

test('10. Courier attempts notification to arbitrary UID or another courier -> DENIED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');
  await assertFails(
    db.collection('notifications').doc('ntf_bad_1').set({
      targetUserId: 'kurir_2',
      title: 'Spam',
      message: 'Target salah',
      type: 'completed',
      pickupId: 'p1',
      ticketCode: 'SLG-20261208-101',
      isRead: false,
      createdById: 'kurir_1',
      createdAt: serverTs(),
    })
  );
  await assertFails(
    db.collection('notifications').doc('ntf_bad_2').set({
      targetUserId: 'fake_uid_999',
      title: 'Spam',
      message: 'UID fiktif',
      type: 'completed',
      pickupId: 'p1',
      ticketCode: 'SLG-20261208-101',
      isRead: false,
      createdById: 'kurir_1',
      createdAt: serverTs(),
    })
  );
});

test('11. Operational deletion of pickups blocked for courier, CS, admin, and superadmin -> DENIED', async () => {
  await assertFails(authedDb('kurir_1', 'kurir.andi@gmail.com').collection('pickups').doc('p1').delete());
  await assertFails(authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true).collection('pickups').doc('p1').delete());
  await assertFails(authedDb('admin_1', 'admin.salatiga@gmail.com').collection('pickups').doc('p1').delete());
  await assertFails(authedDb('super_1', 'jnesala3@gmail.com').collection('pickups').doc('p1').delete());
});

test('12. Audit log modification or deletion blocked even for superadmin -> DENIED', async () => {
  const superDb = authedDb('super_1', 'jnesala3@gmail.com');
  await assertFails(
    superDb.collection('pickups').doc('p1').collection('logs').doc('log_1').update({
      note: 'Riwayat diubah',
    })
  );
  await assertFails(
    superDb.collection('pickups').doc('p1').collection('logs').doc('log_1').delete()
  );
});

test('13. Auditable status correction by Admin/Superadmin with mandatory log -> ALLOWED', async () => {
  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  const batch = adminDb.batch();
  batch.update(adminDb.collection('pickups').doc('p2'), {
    status: 'reassigned_needed',
    lastCorrectionId: 'cor_valid_1',
    areaMismatchNote: 'Koreksi salah input gagal, butuh alih kurir',
    updatedAt: serverTs(),
  });
  batch.set(adminDb.collection('pickups').doc('p2').collection('logs').doc('cor_valid_1'), {
    action: 'status_corrected',
    actorId: 'admin_1',
    actorName: 'Hendra Admin',
    actorRole: 'admin',
    fromStatus: 'failed',
    toStatus: 'reassigned_needed',
    reason: 'Kurir salah klik gagal padahal toko buka kembali',
    note: 'Koreksi status (Gagal Pickup -> Butuh Alih Area)',
    timestamp: serverTs(),
  });
  await assertSucceeds(batch.commit());
});

test('14. Hub & Traffic Admin explicitly assigned as pickup officer completes own pickup with valid proof -> ALLOWED', async () => {
  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  await assertSucceeds(
    adminDb.collection('pickups').doc('p_admin').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p_admin',
      proofNote: 'Diambil langsung oleh Hub & Traffic Admin saat backup lapangan',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

assert.ok(true);
