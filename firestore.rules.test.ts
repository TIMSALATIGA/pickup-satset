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

    await db.collection('staff_accounts').doc('stf_legacy_kurir1').set({
      email: 'kurir.andi@gmail.com',
      displayName: 'Andi Rider',
      phone: '081226011101',
      role: 'kurir',
      isActive: true,
      linkedUid: 'kurir_1',
      createdByUid: 'super_1',
      createdAt: now,
      updatedAt: now,
    });

    await db.collection('pickups').doc('p_legacy').set({
      ticketCode: 'SLG-20261208-104',
      customerName: 'Toko Oleh-oleh Legacy',
      customerPhone: '081322334455',
      address: 'Jl. Imam Bonjol No. 5, Sidorejo',
      district: 'Sidorejo',
      lat: -7.321,
      lng: 110.495,
      packageCount: 1,
      estimatedWeightKg: 1.5,
      status: 'assigned',
      assignedCourierId: 'stf_legacy_kurir1',
      assignedCourierName: 'Andi Rider',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      reassignmentCount: 0,
      dateKey: '2026-12-08',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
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

test('7. Assigned courier completes picked_up or failed without photo (ALLOWED) while invalid/mismatched proofPhotoUrl remains DENIED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');

  // Non-existent proof document -> DENIED
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://missing_proof',
      proofNote: 'Foto palsu',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Mismatched proof belonging to pickup p2 -> DENIED
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: 'fsproof://proof_p2',
      proofNote: 'Foto pickup lain',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Empty proofPhotoUrl string -> DENIED
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofPhotoUrl: '',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Invalid proof on failed -> DENIED
  await assertFails(
    db.collection('pickups').doc('p1').update({
      status: 'failed',
      failureReason: 'Toko / Rumah Tutup',
      proofPhotoUrl: 'fsproof://missing_proof',
      updatedAt: serverTs(),
    })
  );

  // Completed picked_up WITHOUT proofPhotoUrl -> ALLOWED
  await assertSucceeds(
    db.collection('pickups').doc('p1').update({
      status: 'picked_up',
      proofNote: 'Selesai tanpa foto',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Failed WITHOUT proofPhotoUrl -> ALLOWED
  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  await assertSucceeds(
    adminDb.collection('pickups').doc('p_admin').update({
      status: 'failed',
      failureReason: 'Toko / Rumah Tutup',
      proofNote: 'Tutup tanpa foto',
      updatedAt: serverTs(),
    })
  );
});

test('7b. Assigned courier uploads proof photo and submits failed pickup with atomic audit log -> ALLOWED', async () => {
  const db = authedDb('kurir_1', 'kurir.andi@gmail.com');

  await assertSucceeds(
    db.collection('pickup_proofs').doc('prf_failed_1').set({
      pickupId: 'p1',
      ticketCode: 'SLG-20261208-101',
      uploadedById: 'kurir_1',
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/',
      createdAt: serverTs(),
    })
  );

  const batch = db.batch();
  batch.update(db.collection('pickups').doc('p1'), {
    status: 'failed',
    proofPhotoUrl: 'fsproof://prf_failed_1',
    failureReason: 'Muatan Melebihi Kapasitas',
    proofNote: 'terlewat',
    updatedAt: serverTs(),
  });
  batch.set(db.collection('pickups').doc('p1').collection('logs').doc('log_failed_1'), {
    action: 'failed',
    actorId: 'kurir_1',
    actorName: 'Andi Rider',
    actorRole: 'kurir',
    note: 'Gagal pickup (Muatan Melebihi Kapasitas). terlewat',
    timestamp: serverTs(),
  });
  await assertSucceeds(batch.commit());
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

test('15. Legacy courier without inviteId completes task assigned to staff_accounts doc linked via linkedUid -> ALLOWED', async () => {
  const kurir1Db = authedDb('kurir_1', 'kurir.andi@gmail.com');
  await assertSucceeds(
    kurir1Db.collection('pickups').doc('p_legacy').update({
      status: 'picked_up',
      proofNote: 'Legacy staff_accounts linkedUid match',
      pickedUpAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  const kurir2Db = authedDb('kurir_2', 'driver.dimas@gmail.com');
  await assertFails(kurir2Db.collection('pickups').doc('p_legacy').get());
});

test('16. Re-open failed task to pending by superadmin, atasan, and admin with atomic reopened log -> ALLOWED', async () => {
  const actors: Array<{
    uid: string;
    email: string;
    name: string;
    role: string;
    reopenId: string;
  }> = [
    {
      uid: 'super_1',
      email: 'jnesala3@gmail.com',
      name: 'Control Tower Lead',
      role: 'superadmin',
      reopenId: 'rop_super_1',
    },
    {
      uid: 'atasan_1',
      email: 'atasan.salatiga@gmail.com',
      name: 'Agus Branch Head',
      role: 'atasan',
      reopenId: 'rop_atasan_1',
    },
    {
      uid: 'admin_1',
      email: 'admin.salatiga@gmail.com',
      name: 'Hendra Admin',
      role: 'admin',
      reopenId: 'rop_admin_1',
    },
  ];

  for (const actor of actors) {
    await testEnv.clearFirestore();
    await seedFixtureData();

    const db = authedDb(actor.uid, actor.email);
    const batch = db.batch();
    batch.update(db.collection('pickups').doc('p2'), {
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      lastCorrectionId: actor.reopenId,
      updatedAt: serverTs(),
    });
    batch.set(db.collection('pickups').doc('p2').collection('logs').doc(actor.reopenId), {
      action: 'reopened',
      actorId: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      fromStatus: 'failed',
      toStatus: 'pending',
      reason: 'Toko / Rumah Tutup',
      note: `Task di-reopen oleh ${actor.name}. Alasan gagal sebelumnya: Toko / Rumah Tutup`,
      timestamp: serverTs(),
    });
    await assertSucceeds(batch.commit());
  }
});

test('17. Re-open failed task attempted by CS, kurir, or driver -> DENIED', async () => {
  const unauthorized: Array<{
    uid: string;
    email: string;
    name: string;
    role: string;
    isPassword?: boolean;
  }> = [
    {
      uid: 'cs_1',
      email: 'cs.pagi@dispatcher.jnesalatiga.local',
      name: 'Siti Dispatcher',
      role: 'cs',
      isPassword: true,
    },
    {
      uid: 'kurir_1',
      email: 'kurir.andi@gmail.com',
      name: 'Andi Rider',
      role: 'kurir',
    },
    {
      uid: 'kurir_2',
      email: 'driver.dimas@gmail.com',
      name: 'Dimas Driver',
      role: 'driver',
    },
  ];

  for (const actor of unauthorized) {
    const db = authedDb(actor.uid, actor.email, Boolean(actor.isPassword));
    const batch = db.batch();
    batch.update(db.collection('pickups').doc('p2'), {
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      lastCorrectionId: `rop_bad_${actor.uid}`,
      updatedAt: serverTs(),
    });
    batch.set(
      db.collection('pickups').doc('p2').collection('logs').doc(`rop_bad_${actor.uid}`),
      {
        action: 'reopened',
        actorId: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        fromStatus: 'failed',
        toStatus: 'pending',
        reason: 'Mencoba reopen tanpa hak akses',
        note: 'Reopen ilegal',
        timestamp: serverTs(),
      }
    );
    await assertFails(batch.commit());
  }
});

test('18. Re-open failed task without atomic reopened log -> DENIED', async () => {
  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  await assertFails(
    adminDb.collection('pickups').doc('p2').update({
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      lastCorrectionId: 'rop_missing_log',
      updatedAt: serverTs(),
    })
  );

  const atasanDb = authedDb('atasan_1', 'atasan.salatiga@gmail.com');
  await assertFails(
    atasanDb.collection('pickups').doc('p2').update({
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      lastCorrectionId: 'rop_missing_log_atasan',
      updatedAt: serverTs(),
    })
  );
});

test('19. Create pickup without district field (with required lat/lng) -> ALLOWED', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  await assertSucceeds(
    csDb.collection('pickups').doc('p_no_district').set({
      ticketCode: 'SLG-20261209-201',
      customerName: 'Toko Baru Tanpa Kec',
      customerPhone: '081234567891',
      address: 'Jl. Pemuda No. 10, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 2,
      estimatedWeightKg: 3,
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: 'Siti Rahmawati',
      inputOperatorUid: 'cs_1',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      createdAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('20. Create pickup with valid legacy district field -> ALLOWED', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  await assertSucceeds(
    csDb.collection('pickups').doc('p_valid_district').set({
      ticketCode: 'SLG-20261209-202',
      customerName: 'Toko Lama Sidorejo',
      customerPhone: '081234567892',
      address: 'Jl. Diponegoro No. 22, Sidorejo',
      district: 'Sidorejo',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 1,
      estimatedWeightKg: 1.5,
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: 'Siti Rahmawati',
      inputOperatorUid: 'cs_1',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      createdAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('21. Create pickup with invalid district field -> DENIED', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  await assertFails(
    csDb.collection('pickups').doc('p_invalid_district').set({
      ticketCode: 'SLG-20261209-203',
      customerName: 'Toko Kec Invalid',
      customerPhone: '081234567893',
      address: 'Jl. Merbabu No. 3, Salatiga',
      district: 'Banyumanik',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 1,
      estimatedWeightKg: 1,
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: 'Siti Rahmawati',
      inputOperatorUid: 'cs_1',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      createdAt: serverTs(),
      updatedAt: serverTs(),
    })
  );
});

test('22. Full batch completion (picked_up & failed without photo) + post-commit notification by Rider (kurir) and Driver (driver) -> ALLOWED', async () => {
  const kurirDb = authedDb('kurir_1', 'kurir.andi@gmail.com');
  const kurirBatch = kurirDb.batch();
  kurirBatch.update(kurirDb.collection('pickups').doc('p1'), {
    status: 'picked_up',
    proofNote: '',
    pickedUpAt: serverTs(),
    updatedAt: serverTs(),
  });
  kurirBatch.set(kurirDb.collection('pickups').doc('p1').collection('logs').doc('log_kurir_done'), {
    action: 'completed',
    actorId: 'kurir_1',
    actorName: 'Andi Rider',
    actorRole: 'kurir',
    note: 'Pickup selesai oleh kurir yang ditugaskan.',
    timestamp: serverTs(),
  });
  await assertSucceeds(kurirBatch.commit());
  await assertSucceeds(
    kurirDb.collection('notifications').doc('ntf_kurir_done').set({
      targetUserId: 'role:cs_admin',
      title: 'Pickup Selesai · SLG-20261208-101',
      message: 'Andi Rider menyelesaikan pickup Toko Batik Salatiga.',
      type: 'completed',
      pickupId: 'p1',
      ticketCode: 'SLG-20261208-101',
      isRead: false,
      createdById: 'kurir_1',
      createdAt: serverTs(),
    })
  );

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('pickups').doc('p_driver_active').set({
      ticketCode: 'SLG-20261209-301',
      customerName: 'PT Maju Driver',
      customerPhone: '081234567894',
      address: 'Jl. Veteran No. 10, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 5,
      estimatedWeightKg: 12,
      status: 'assigned',
      assignedCourierId: 'kurir_2',
      assignedCourierName: 'Dimas Driver',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: 'Siti Rahmawati',
      inputOperatorUid: 'cs_1',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });

  const driverDb = authedDb('kurir_2', 'driver.dimas@gmail.com');
  const driverBatch = driverDb.batch();
  driverBatch.update(driverDb.collection('pickups').doc('p_driver_active'), {
    status: 'failed',
    failureReason: 'Toko / Rumah Tutup',
    proofNote: '',
    updatedAt: serverTs(),
  });
  driverBatch.set(
    driverDb.collection('pickups').doc('p_driver_active').collection('logs').doc('log_driver_fail'),
    {
      action: 'failed',
      actorId: 'kurir_2',
      actorName: 'Dimas Driver',
      actorRole: 'driver',
      note: 'Gagal pickup (Toko / Rumah Tutup).',
      timestamp: serverTs(),
    }
  );
  await assertSucceeds(driverBatch.commit());
});

test('23. Unlinked active staff_accounts doc assigned to pickup matches verified email of Rider/Driver -> ALLOWED (and mismatched email DENIED)', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('staff_accounts').doc('stf_reinvited_driver').set({
      email: 'driver.dimas@gmail.com',
      displayName: 'Dimas Driver',
      phone: '081226011103',
      role: 'driver',
      isActive: true,
      createdByUid: 'super_1',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('pickups').doc('p_unlinked_staff').set({
      ticketCode: 'SLG-20261209-302',
      customerName: 'Gudang Unlinked',
      customerPhone: '081234567895',
      address: 'Jl. Soekarno Hatta No. 15, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 4,
      estimatedWeightKg: 8,
      status: 'assigned',
      assignedCourierId: 'stf_reinvited_driver',
      assignedCourierName: 'Dimas Driver',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: 'Siti Rahmawati',
      inputOperatorUid: 'cs_1',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });

  const kurir1Db = authedDb('kurir_1', 'kurir.andi@gmail.com');
  await assertFails(kurir1Db.collection('pickups').doc('p_unlinked_staff').get());

  const driverDb = authedDb('kurir_2', 'driver.dimas@gmail.com');
  await assertSucceeds(driverDb.collection('pickups').doc('p_unlinked_staff').get());

  const batch = driverDb.batch();
  batch.update(driverDb.collection('pickups').doc('p_unlinked_staff'), {
    status: 'picked_up',
    proofNote: '',
    pickedUpAt: serverTs(),
    updatedAt: serverTs(),
  });
  batch.set(
    driverDb.collection('pickups').doc('p_unlinked_staff').collection('logs').doc('log_unlinked_done'),
    {
      action: 'completed',
      actorId: 'kurir_2',
      actorName: 'Dimas Driver',
      actorRole: 'driver',
      note: 'Pickup selesai oleh kurir yang ditugaskan.',
      timestamp: serverTs(),
    }
  );
  await assertSucceeds(batch.commit());
});

test('24. Bucket Pickup List return flow: CS/Admin return assigned task to pending bucket (ALLOWED) while kurir/driver cannot (DENIED)', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const csBatch = csDb.batch();
  csBatch.update(csDb.collection('pickups').doc('p1'), {
    status: 'pending',
    assignedCourierId: '',
    assignedCourierName: 'Belum Ditugaskan',
    areaMismatchNote: '',
    updatedAt: serverTs(),
  });
  csBatch.set(csDb.collection('pickups').doc('p1').collection('logs').doc('log_bucket_1'), {
    action: 'status_changed',
    actorId: 'cs_1',
    actorName: 'Siti Dispatcher',
    actorRole: 'cs',
    fromCourierName: 'Andi Rider',
    fromStatus: 'arrived',
    toStatus: 'pending',
    note: 'Task dikembalikan dari Andi Rider ke Bucket Pickup List oleh Siti Dispatcher.',
    timestamp: serverTs(),
  });
  await assertSucceeds(csBatch.commit());

  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  const adminBatch = adminDb.batch();
  adminBatch.update(adminDb.collection('pickups').doc('p_admin'), {
    status: 'pending',
    assignedCourierId: '',
    assignedCourierName: 'Belum Ditugaskan',
    areaMismatchNote: '',
    updatedAt: serverTs(),
  });
  adminBatch.set(adminDb.collection('pickups').doc('p_admin').collection('logs').doc('log_bucket_2'), {
    action: 'status_changed',
    actorId: 'admin_1',
    actorName: 'Hendra Admin',
    actorRole: 'admin',
    fromCourierName: 'Hendra Admin',
    fromStatus: 'arrived',
    toStatus: 'pending',
    note: 'Task dikembalikan dari Hendra Admin ke Bucket Pickup List oleh Hendra Admin.',
    timestamp: serverTs(),
  });
  await assertSucceeds(adminBatch.commit());

  const kurirDb = authedDb('kurir_2', 'driver.dimas@gmail.com');
  await assertFails(
    kurirDb.collection('pickups').doc('p_legacy').update({
      status: 'pending',
      assignedCourierId: '',
      assignedCourierName: 'Belum Ditugaskan',
      updatedAt: serverTs(),
    })
  );
});

test('25. Legacy task with untouched empty inputOperatorName and mixed-case unlinked staff email can be completed by assigned driver -> ALLOWED', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('staff_accounts').doc('stf_mixedcase_driver').set({
      email: 'Driver.Dimas@GMAIL.COM',
      displayName: 'Dimas Driver',
      phone: '081226011103',
      role: 'driver',
      isActive: true,
      createdByUid: 'super_1',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('pickups').doc('p_legacy_mixed').set({
      ticketCode: 'SLG-20261209-303',
      customerName: 'Toko Lawas Mixed Case',
      customerPhone: '081234567896',
      address: 'Jl. Diponegoro No. 88, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      packageCount: 2,
      estimatedWeightKg: 4,
      status: 'assigned',
      assignedCourierId: 'stf_mixedcase_driver',
      assignedCourierName: 'Dimas Driver',
      createdById: 'cs_1',
      createdByName: 'Siti Dispatcher',
      inputOperatorName: '',
      reassignmentCount: 0,
      dateKey: '2026-12-09',
      assignedAt: now,
      createdAt: now,
      updatedAt: now,
    });
  });

  const driverDb = authedDb('kurir_2', 'driver.dimas@gmail.com');
  const batch = driverDb.batch();
  batch.update(driverDb.collection('pickups').doc('p_legacy_mixed'), {
    status: 'picked_up',
    proofNote: 'Sukses tanpa foto',
    pickedUpAt: serverTs(),
    updatedAt: serverTs(),
  });
  batch.set(
    driverDb.collection('pickups').doc('p_legacy_mixed').collection('logs').doc('log_mixed_done'),
    {
      action: 'completed',
      actorId: 'kurir_2',
      actorName: 'Dimas Driver',
      actorRole: 'driver',
      note: 'Pickup selesai oleh kurir yang ditugaskan.',
      timestamp: serverTs(),
    }
  );
  await assertSucceeds(batch.commit());
});

test('26. saved_customers PII isolation & create: dispatchers allowed, kurir/driver denied, shadow fields denied', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const kurirDb = authedDb('kurir_1', 'kurir.andi@gmail.com');

  await assertSucceeds(
    csDb.collection('saved_customers').doc('cust_batik_1').set({
      customerName: 'Toko Batik Merbabu',
      customerPhone: '081234567890',
      address: 'Jl. Diponegoro No. 12, Sidorejo',
      lat: -7.3264,
      lng: 110.4996,
      notes: 'Masuk lewat pintu samping',
      usageCount: 1,
      lastPickupId: 'p1',
      lastTicketCode: 'SLG-20261208-101',
      lastPickupAt: serverTs(),
      createdById: 'cs_1',
      lastUsedById: 'cs_1',
      createdAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Dispatcher can get/list
  await assertSucceeds(csDb.collection('saved_customers').doc('cust_batik_1').get());
  await assertSucceeds(csDb.collection('saved_customers').limit(10).get());

  // Field courier cannot read or write customer directory PII
  await assertFails(kurirDb.collection('saved_customers').doc('cust_batik_1').get());
  await assertFails(kurirDb.collection('saved_customers').limit(10).get());
  await assertFails(
    kurirDb.collection('saved_customers').doc('cust_kurir_spoof').set({
      customerName: 'Spoof Toko',
      customerPhone: '081234567899',
      address: 'Jl. Sudirman No. 1',
      lat: -7.3264,
      lng: 110.4996,
      usageCount: 1,
      createdById: 'kurir_1',
      createdAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // Shadow field rejected
  await assertFails(
    csDb.collection('saved_customers').doc('cust_shadow').set({
      customerName: 'Toko Shadow',
      customerPhone: '081234567899',
      address: 'Jl. Sudirman No. 2',
      lat: -7.3264,
      lng: 110.4996,
      usageCount: 1,
      createdById: 'cs_1',
      createdAt: serverTs(),
      updatedAt: serverTs(),
      vipFlag: true,
    })
  );
});

test('27. saved_customers auto-upsert by cs/admin allowed for operational metadata, but identity edit and delete denied', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('saved_customers').doc('cust_repeat_1').set({
      customerName: 'CV Jaya Abadi',
      customerPhone: '081226001234',
      address: 'Jl. Imam Bonjol No. 50, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      notes: 'Ambil sore',
      usageCount: 1,
      createdById: 'cs_1',
      createdAt: now,
      updatedAt: now,
    });
  });

  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');

  // Repeat pickup metadata update allowed for dispatcher
  await assertSucceeds(
    csDb.collection('saved_customers').doc('cust_repeat_1').update({
      notes: 'Ambil jam 15.00 WIB',
      lat: -7.327,
      lng: 110.501,
      usageCount: 2,
      lastUsedById: 'cs_1',
      lastPickupId: 'p_repeat',
      lastTicketCode: 'SLG-20261210-105',
      lastPickupAt: serverTs(),
      updatedAt: serverTs(),
    })
  );

  // cs and admin cannot edit identity fields (customerName / customerPhone / address) or delete
  await assertFails(
    csDb.collection('saved_customers').doc('cust_repeat_1').update({
      customerName: 'Nama Diubah CS',
      updatedAt: serverTs(),
    })
  );
  await assertFails(
    adminDb.collection('saved_customers').doc('cust_repeat_1').update({
      address: 'Alamat Diubah Admin',
      updatedAt: serverTs(),
    })
  );
  await assertFails(csDb.collection('saved_customers').doc('cust_repeat_1').delete());
  await assertFails(adminDb.collection('saved_customers').doc('cust_repeat_1').delete());
});

test('28. superadmin and atasan (Branch Head) can edit all customer fields and delete saved_customers', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('saved_customers').doc('cust_branch_1').set({
      customerName: 'Toko Roti Lama',
      customerPhone: '081226009999',
      address: 'Jl. Pemuda No. 8, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      notes: 'Pintu depan',
      usageCount: 3,
      createdById: 'cs_1',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('saved_customers').doc('cust_branch_2').set({
      customerName: 'Toko Akan Dihapus',
      customerPhone: '081226008888',
      address: 'Jl. Veteran No. 9, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      usageCount: 1,
      createdById: 'cs_1',
      createdAt: now,
      updatedAt: now,
    });
  });

  const atasanDb = authedDb('atasan_1', 'atasan.salatiga@gmail.com');
  const superDb = authedDb('super_1', 'jnesala3@gmail.com');

  await assertSucceeds(
    atasanDb.collection('saved_customers').doc('cust_branch_1').update({
      customerName: 'Toko Roti Cabang Pusat',
      customerPhone: '081226007777',
      address: 'Jl. Pemuda No. 8B, Salatiga',
      lat: -7.328,
      lng: 110.502,
      notes: 'Pintu gerbang hijau',
      updatedAt: serverTs(),
    })
  );

  await assertSucceeds(atasanDb.collection('saved_customers').doc('cust_branch_2').delete());
  await assertSucceeds(superDb.collection('saved_customers').doc('cust_branch_1').delete());
});

test('29. Retur Level Petugas (cs & atasan): batch create retur_batches + retur_items with petugasName, query by resiNorm, read sellers/reasons -> ALLOWED', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection('retur_sellers').doc('sel_batik').set({
      nama: 'Toko Batik Merbabu',
      aktif: true,
    });
    await db.collection('retur_reasons').doc('rsn_double').set({
      nama: 'Barang Double',
      aktif: true,
    });
  });

  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const atasanDb = authedDb('atasan_1', 'atasan.salatiga@gmail.com');

  const batch = csDb.batch();
  batch.set(csDb.collection('retur_batches').doc('batch_cs_1'), {
    tanggal: '2026-12-15',
    jumlah: 1,
    petugasName: 'Budi Gudang',
    savedBy: 'cs_1',
    savedAt: serverTs(),
  });
  batch.set(csDb.collection('retur_items').doc('ritm_cs_1'), {
    tanggalMasuk: '2026-12-15',
    seller: 'Toko Batik Merbabu',
    resi: 'JNE-00123-AB',
    resiNorm: 'JNE-00123-AB',
    remark: 'Dus penyok sedikit',
    alasan: 'Barang Double',
    petugasName: 'Budi Gudang',
    savedBy: 'cs_1',
    savedByName: 'Siti Dispatcher',
    savedAt: serverTs(),
    batchId: 'batch_cs_1',
  });
  await assertSucceeds(batch.commit());

  await assertSucceeds(
    csDb.collection('retur_items').where('resiNorm', '==', 'JNE-00123-AB').limit(5).get()
  );
  await assertSucceeds(atasanDb.collection('retur_items').limit(10).get());
  await assertSucceeds(atasanDb.collection('retur_batches').doc('batch_cs_1').get());
  await assertSucceeds(csDb.collection('retur_sellers').limit(10).get());
  await assertSucceeds(csDb.collection('retur_reasons').limit(10).get());
});

test('30. Retur create without valid petugasName (missing, whitespace-only, or 1 char) or spoofed savedBy -> DENIED', async () => {
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);

  await assertFails(
    csDb.collection('retur_items').doc('ritm_no_petugas').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Batik Merbabu',
      resi: 'JNE-99901',
      resiNorm: 'JNE-99901',
      remark: '',
      alasan: 'Barang Double',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: serverTs(),
      batchId: 'batch_invalid_1',
    })
  );

  await assertFails(
    csDb.collection('retur_items').doc('ritm_space_petugas').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Batik Merbabu',
      resi: 'JNE-99902',
      resiNorm: 'JNE-99902',
      remark: '',
      alasan: 'Barang Double',
      petugasName: '   ',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: serverTs(),
      batchId: 'batch_invalid_2',
    })
  );

  await assertFails(
    csDb.collection('retur_batches').doc('batch_short_petugas').set({
      tanggal: '2026-12-15',
      jumlah: 1,
      petugasName: 'A',
      savedBy: 'cs_1',
      savedAt: serverTs(),
    })
  );

  await assertFails(
    csDb.collection('retur_items').doc('ritm_spoof_uid').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Batik Merbabu',
      resi: 'JNE-99903',
      resiNorm: 'JNE-99903',
      remark: '',
      alasan: 'Barang Double',
      petugasName: 'Budi Gudang',
      savedBy: 'admin_1',
      savedByName: 'Hendra Admin',
      savedAt: serverTs(),
      batchId: 'batch_invalid_3',
    })
  );
});

test('31. Retur read/write attempted by kurir & driver -> DENIED across all retur_* collections', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('retur_items').doc('ritm_existing').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Batik Merbabu',
      resi: 'JNE-11122',
      resiNorm: 'JNE-11122',
      remark: '',
      alasan: 'Barang Double',
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: now,
      batchId: 'batch_existing',
    });
    await db.collection('retur_batches').doc('batch_existing').set({
      tanggal: '2026-12-15',
      jumlah: 1,
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedAt: now,
    });
    await db.collection('retur_sellers').doc('sel_1').set({ nama: 'Toko A', aktif: true });
    await db.collection('retur_reasons').doc('rsn_1').set({ nama: 'Barang Double', aktif: true });
  });

  const kurirDb = authedDb('kurir_1', 'kurir.andi@gmail.com');
  const driverDb = authedDb('kurir_2', 'driver.dimas@gmail.com');

  for (const agentDb of [kurirDb, driverDb]) {
    await assertFails(agentDb.collection('retur_items').doc('ritm_existing').get());
    await assertFails(agentDb.collection('retur_items').limit(5).get());
    await assertFails(agentDb.collection('retur_batches').doc('batch_existing').get());
    await assertFails(agentDb.collection('retur_batches').limit(5).get());
    await assertFails(agentDb.collection('retur_sellers').doc('sel_1').get());
    await assertFails(agentDb.collection('retur_sellers').limit(5).get());
    await assertFails(agentDb.collection('retur_reasons').doc('rsn_1').get());
    await assertFails(agentDb.collection('retur_reasons').limit(5).get());

    await assertFails(
      agentDb.collection('retur_items').doc('ritm_kurir_spoof').set({
        tanggalMasuk: '2026-12-15',
        seller: 'Toko A',
        resi: 'JNE-7777',
        resiNorm: 'JNE-7777',
        remark: '',
        alasan: 'Barang Double',
        petugasName: 'Andi Rider',
        savedBy: 'kurir_1',
        savedByName: 'Andi Rider',
        savedAt: serverTs(),
        batchId: 'batch_kurir',
      })
    );
  }
});

test('32. Retur Level Petugas (cs & atasan) cannot update/delete retur_items or create/update retur_sellers & retur_reasons -> DENIED', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('retur_items').doc('ritm_lock_test').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko A',
      resi: 'JNE-22233',
      resiNorm: 'JNE-22233',
      remark: 'Awal',
      alasan: 'Barang Double',
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: now,
      batchId: 'batch_lock_test',
    });
    await db.collection('retur_sellers').doc('sel_lock').set({ nama: 'Toko A', aktif: true });
    await db.collection('retur_reasons').doc('rsn_lock').set({ nama: 'Barang Double', aktif: true });
  });

  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const atasanDb = authedDb('atasan_1', 'atasan.salatiga@gmail.com');

  for (const petugasDb of [csDb, atasanDb]) {
    await assertFails(
      petugasDb.collection('retur_items').doc('ritm_lock_test').update({
        remark: 'Diedit petugas',
        updatedBy: 'cs_1',
        updatedAt: serverTs(),
      })
    );
    await assertFails(petugasDb.collection('retur_items').doc('ritm_lock_test').delete());
    await assertFails(
      petugasDb.collection('retur_sellers').doc('sel_new').set({
        nama: 'Seller Baru Ilegal',
        aktif: true,
      })
    );
    await assertFails(
      petugasDb.collection('retur_sellers').doc('sel_lock').update({
        aktif: false,
      })
    );
    await assertFails(
      petugasDb.collection('retur_reasons').doc('rsn_new').set({
        nama: 'Alasan Ilegal',
        aktif: true,
      })
    );
    await assertFails(
      petugasDb.collection('retur_reasons').doc('rsn_lock').update({
        aktif: false,
      })
    );
  }
});

test('33. Retur Level Admin (admin & superadmin): update/delete retur_items and manage retur_sellers/retur_reasons -> ALLOWED', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('retur_items').doc('ritm_admin_edit').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Awal',
      resi: 'JNE-33344',
      resiNorm: 'JNE-33344',
      remark: 'Sebelum edit',
      alasan: 'Barang Double',
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: now,
      batchId: 'batch_admin_edit',
    });
    await db.collection('retur_items').doc('ritm_admin_del').set({
      tanggalMasuk: '2026-12-15',
      seller: 'Toko Hapus',
      resi: 'JNE-44455',
      resiNorm: 'JNE-44455',
      remark: '',
      alasan: 'Barang Double',
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedByName: 'Siti Dispatcher',
      savedAt: now,
      batchId: 'batch_admin_edit',
    });
  });

  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  const superDb = authedDb('super_1', 'jnesala3@gmail.com');

  await assertSucceeds(
    adminDb.collection('retur_items').doc('ritm_admin_edit').update({
      seller: 'Toko Revisi Admin',
      remark: 'Sudah dikoreksi admin',
      updatedBy: 'admin_1',
      updatedAt: serverTs(),
    })
  );

  await assertSucceeds(
    adminDb.collection('retur_sellers').doc('sel_admin_1').set({
      nama: 'Seller Salatiga',
      aktif: true,
      updatedBy: 'admin_1',
      updatedAt: serverTs(),
    })
  );
  await assertSucceeds(
    superDb.collection('retur_sellers').doc('sel_admin_1').update({
      nama: 'Seller Salatiga Utama',
      aktif: false,
      updatedBy: 'super_1',
      updatedAt: serverTs(),
    })
  );

  await assertSucceeds(
    superDb.collection('retur_reasons').doc('rsn_admin_1').set({
      nama: 'Alamat Tidak Lengkap',
      aktif: true,
      updatedBy: 'super_1',
      updatedAt: serverTs(),
    })
  );

  await assertSucceeds(adminDb.collection('retur_items').doc('ritm_admin_del').delete());
});

test('34. Retur batches immutable & sellers/reasons cannot be deleted even by admin/superadmin -> DENIED', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('retur_batches').doc('batch_immutable').set({
      tanggal: '2026-12-15',
      jumlah: 2,
      petugasName: 'Budi Gudang',
      savedBy: 'cs_1',
      savedAt: now,
    });
    await db.collection('retur_sellers').doc('sel_keep').set({ nama: 'Toko Keep', aktif: true });
    await db.collection('retur_reasons').doc('rsn_keep').set({ nama: 'Barang Double', aktif: true });
  });

  const adminDb = authedDb('admin_1', 'admin.salatiga@gmail.com');
  const superDb = authedDb('super_1', 'jnesala3@gmail.com');

  for (const mgrDb of [adminDb, superDb]) {
    await assertFails(
      mgrDb.collection('retur_batches').doc('batch_immutable').update({
        jumlah: 10,
      })
    );
    await assertFails(mgrDb.collection('retur_batches').doc('batch_immutable').delete());
    await assertFails(mgrDb.collection('retur_sellers').doc('sel_keep').delete());
    await assertFails(mgrDb.collection('retur_reasons').doc('rsn_keep').delete());
  }
});

test('35. saved_customers ignoredDuplicateIds validates every list element (0..49) and max length 50', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = tsNow();
    await db.collection('saved_customers').doc('cust_dup_guard').set({
      customerName: 'Toko Guard Duplikat',
      customerPhone: '081226005555',
      address: 'Jl. Diponegoro No. 100, Salatiga',
      lat: -7.3264,
      lng: 110.4996,
      usageCount: 1,
      createdById: 'cs_1',
      createdAt: now,
      updatedAt: now,
    });
  });

  const superDb = authedDb('super_1', 'jnesala3@gmail.com');
  const atasanDb = authedDb('atasan_1', 'atasan.salatiga@gmail.com');
  const csDb = authedDb('cs_1', 'cs.pagi@dispatcher.jnesalatiga.local', true);
  const docRef = superDb.collection('saved_customers').doc('cust_dup_guard');

  // Empty list -> ALLOWED
  await assertSucceeds(
    docRef.update({
      ignoredDuplicateIds: [],
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Full 50 valid IDs (indices 0..49) -> ALLOWED
  const valid50 = Array.from({ length: 50 }, (_, i) => `cust_valid_${i}`);
  await assertSucceeds(
    docRef.update({
      ignoredDuplicateIds: valid50,
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Non-string at index 1 -> DENIED
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: ['cust_ok_0', 12345],
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Non-string at index 49 (last allowed slot) -> DENIED
  const badTypeAt49: unknown[] = Array.from({ length: 49 }, (_, i) => `cust_ok_${i}`);
  badTypeAt49.push(999);
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: badTypeAt49,
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Empty string at index 2 -> DENIED
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: ['cust_ok_0', 'cust_ok_1', ''],
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Oversized string (> 128 chars) at index 3 -> DENIED
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: ['cust_ok_0', 'cust_ok_1', 'cust_ok_2', 'a'.repeat(129)],
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Invalid character at index 1 -> DENIED
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: ['cust_ok_0', 'bad/id with space'],
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // More than 50 elements (51 valid IDs) -> DENIED
  const tooMany51 = Array.from({ length: 51 }, (_, i) => `cust_valid_${i}`);
  await assertFails(
    docRef.update({
      ignoredDuplicateIds: tooMany51,
      lastUsedById: 'super_1',
      updatedAt: serverTs(),
    })
  );

  // Non-superadmin (atasan / cs) cannot update ignoredDuplicateIds -> DENIED
  await assertFails(
    atasanDb.collection('saved_customers').doc('cust_dup_guard').update({
      ignoredDuplicateIds: ['cust_other_1'],
      updatedAt: serverTs(),
    })
  );
  await assertFails(
    csDb.collection('saved_customers').doc('cust_dup_guard').update({
      ignoredDuplicateIds: ['cust_other_1'],
      lastUsedById: 'cs_1',
      updatedAt: serverTs(),
    })
  );
});

assert.ok(true);


