/**
 * Deterministic demo seed for HomeServicesAutomation ("JobPilot").
 *
 * Idempotent — skips creation when the demo user already exists so repeated
 * `pnpm db:seed` runs are safe.
 *
 * ## What it seeds
 *   1 demo org ("Apex Home Services" / slug `apex-home-services-*`)
 *   1 owner user (demo@homeservices.test / demo-password-123)
 *   4 technicians with varied skills
 *   2 customers
 *   8 jobs (4 scheduled this week, 4 unscheduled)
 *   3 leads (1 qualified, 1 new, 1 lost)
 *   6 communications (confirmations, reminders, follow-ups)
 *
 * ## How to run
 *   pnpm db:seed
 *
 * Requires the `DATABASE_URL`, `DATABASE_MIGRATION_URL`, and
 * `AUTH_DATABASE_URL` env vars (the same ones used by the dev server).
 */
import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';

import { getIdentityPrisma } from '@/server/db/prisma';
import { hashPassword } from '@/lib/auth/password';

async function main() {
  const identity = getIdentityPrisma();

  const DEMO_EMAIL = 'demo@homeservices.test';
  const DEMO_PASSWORD = 'demo-password-123';
  const COMPANY_NAME = 'Apex Home Services';
  const SLUG_PREFIX = 'apex-home-services';

  // --- Idempotency guard ---------------------------------------------------
  const existing = await identity.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true },
  });
  if (existing) {
    console.log('Demo user already exists — skipping seed.');
    await identity.$disconnect();
    return;
  }

  // --- Create demo user + org (via identity role) ---------------------------
  const userId = randomUUID();
  const organizationId = randomUUID();
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  // Auth provisioner expects citext — use the email as-is (identity pool handles it).
  const userEmail = DEMO_EMAIL;

  await identity.$transaction(async (db) => {
    await db.user.create({
      data: {
        id: userId,
        email: userEmail,
        name: 'Demo Owner',
        passwordHash,
      },
    });

    // Reuse the SECURITY DEFINER provisioner that sign-up calls.
    await db.$executeRaw`
      SELECT auth_provision_workspace(
        ${userId}::uuid,
        ${organizationId}::uuid,
        ${COMPANY_NAME},
        ${SLUG_PREFIX}
      )
    `;
  });

  // The provisioner sets a randomized slug suffix; read it back.
  const org = await identity.$queryRaw<{ slug: string }[]>`
    SELECT slug FROM organizations WHERE id = ${organizationId}::uuid
  `;
  const orgSlug = org[0]?.slug ?? SLUG_PREFIX;
  console.log(`Created demo org: "${COMPANY_NAME}" (slug: ${orgSlug})`);

  // --- Insert domain data via migration role (bypasses RLS) -----------------
  const migrationPool = new Pool({
    connectionString: process.env.DATABASE_MIGRATION_URL,
    max: 2,
  });

  const migration = await migrationPool.connect();

  try {
    // Set RLS context so triggers/audit columns see the tenant.
    await migration.query(
      `SELECT set_config('app.organization_id', $1, true)`,
      [organizationId],
    );
    await migration.query(
      `SELECT set_config('app.user_id', $1, true)`,
      [userId],
    );

    // --- OrganizationSettings (update the provisioner-created row) ---------
    await migration.query(
      `UPDATE organization_settings
         SET company_name = $1,
             from_phone = $2,
             from_email = $3,
             business_hours = $4,
             service_types = $5,
             updated_at = now()
       WHERE organization_id = $6`,
      [
        COMPANY_NAME,
        '+15551234567',
        'hello@apexhomeservices.com',
        JSON.stringify({
          monday: { start: '07:00', end: '17:00' },
          tuesday: { start: '07:00', end: '17:00' },
          wednesday: { start: '07:00', end: '17:00' },
          thursday: { start: '07:00', end: '17:00' },
          friday: { start: '07:00', end: '17:00' },
          saturday: { start: '08:00', end: '14:00' },
          sunday: null,
        }),
        ['HVAC', 'Plumbing', 'Electrical', 'Water Heater', 'Drain Cleaning'],
        organizationId,
      ],
    );
    console.log('  ✓ Organization settings updated');

    // --- Technicians -------------------------------------------------------
    // We create 4 techs belonging to the demo org. Even though they aren't
    // linked to user accounts yet, they can be assigned to jobs.
    const techIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const techRows = [
      {
        id: techIds[0],
        name: 'Mike Rodriguez',
        phone: '+15551110001',
        email: 'mike@apexhomeservices.com',
        skills: ['HVAC', 'Electrical'],
        serviceAreas: ['75001', '75002', '75003'],
        color: '#6366f1', // indigo
        workSchedule: JSON.stringify({
          monday: { start: '07:00', end: '17:00' },
          tuesday: { start: '07:00', end: '17:00' },
          wednesday: { start: '07:00', end: '17:00' },
          thursday: { start: '07:00', end: '17:00' },
          friday: { start: '07:00', end: '17:00' },
        }),
      },
      {
        id: techIds[1],
        name: 'David Chen',
        phone: '+15551110002',
        email: 'david@apexhomeservices.com',
        skills: ['Plumbing', 'Water Heater'],
        serviceAreas: ['75001', '75004', '75005'],
        color: '#10b981', // emerald
        workSchedule: JSON.stringify({
          monday: { start: '07:00', end: '17:00' },
          tuesday: { start: '07:00', end: '17:00' },
          wednesday: { start: '07:00', end: '17:00' },
          thursday: { start: '07:00', end: '17:00' },
          friday: { start: '07:00', end: '17:00' },
        }),
      },
      {
        id: techIds[2],
        name: 'Sarah Johnson',
        phone: '+15551110003',
        email: 'sarah@apexhomeservices.com',
        skills: ['HVAC', 'Drain Cleaning'],
        serviceAreas: ['75002', '75003', '75006'],
        color: '#f59e0b', // amber
        workSchedule: JSON.stringify({
          monday: { start: '07:00', end: '15:00' },
          tuesday: { start: '07:00', end: '15:00' },
          wednesday: { start: '07:00', end: '15:00' },
          thursday: { start: '07:00', end: '15:00' },
          friday: { start: '07:00', end: '15:00' },
        }),
      },
      {
        id: techIds[3],
        name: 'James Wilson',
        phone: '+15551110004',
        email: 'james@apexhomeservices.com',
        skills: ['Plumbing', 'Electrical', 'Water Heater'],
        serviceAreas: ['75001', '75002', '75003', '75004'],
        color: '#ef4444', // red
        workSchedule: JSON.stringify({
          monday: { start: '08:00', end: '18:00' },
          tuesday: { start: '08:00', end: '18:00' },
          wednesday: { start: '08:00', end: '18:00' },
          thursday: { start: '08:00', end: '18:00' },
          friday: null,
        }),
      },
    ];

    for (const t of techRows) {
      await migration.query(
        `INSERT INTO technicians (id, organization_id, name, phone, email, skills, service_areas, status, color, work_schedule, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'AVAILABLE', $8, $9, now(), now())`,
        [t.id, organizationId, t.name, t.phone, t.email, t.skills, t.serviceAreas, t.color, t.workSchedule],
      );
    }
    console.log('  ✓ 4 technicians created');

    // --- Customers ---------------------------------------------------------
    const customerIds = [randomUUID(), randomUUID()];
    const customerRows = [
      {
        id: customerIds[0],
        name: 'Patricia Thompson',
        phone: '+12145551001',
        email: 'patricia@example.com',
        addressLine1: '1423 Oak Lane',
        city: 'Dallas',
        region: 'TX',
        postalCode: '75201',
        tags: ['HVAC', 'Seasonal'],
      },
      {
        id: customerIds[1],
        name: 'Robert Garcia',
        phone: '+12145551002',
        email: 'robert@example.com',
        addressLine1: '890 Elm Street',
        addressLine2: 'Apt 4B',
        city: 'Dallas',
        region: 'TX',
        postalCode: '75202',
        tags: ['Plumbing', 'Emergency'],
      },
    ];

    for (const c of customerRows) {
      await migration.query(
        `INSERT INTO customers (id, organization_id, name, phone, email, address_line_1, address_line_2, city, region, postal_code, tags, total_jobs, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, now(), now())`,
        [c.id, organizationId, c.name, c.phone, c.email, c.addressLine1, c.addressLine2 ?? null, c.city, c.region, c.postalCode, c.tags],
      );
    }
    console.log('  ✓ 2 customers created');

    // --- Jobs --------------------------------------------------------------
    // Generate date helpers: this Monday–Friday of the current week.
    const now = new Date();
    const dayOfWeek = now.getUTCDay(); // 0=Sun
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + mondayOffset));

    function day(offset: number, hour: number, minute = 0): Date {
      const d = new Date(monday);
      d.setUTCDate(d.getUTCDate() + offset);
      d.setUTCHours(hour, minute, 0, 0);
      return d;
    }

    const jobRows = [
      // Scheduled jobs
      {
        customerId: customerIds[0],
        technicianId: techIds[0],
        title: 'AC Tune-Up',
        serviceType: 'HVAC',
        status: 'SCHEDULED',
        scheduledStart: day(0, 8, 0),  // Mon 8 AM
        scheduledEnd: day(0, 10, 0),
        estimatedDurationMinutes: 120,
        priority: 1,
      },
      {
        customerId: customerIds[1],
        technicianId: techIds[1],
        title: 'Water Heater Repair',
        serviceType: 'Water Heater',
        status: 'SCHEDULED',
        scheduledStart: day(0, 13, 0), // Mon 1 PM
        scheduledEnd: day(0, 15, 0),
        estimatedDurationMinutes: 120,
        priority: 2,
      },
      {
        customerId: customerIds[0],
        technicianId: techIds[2],
        title: 'Duct Cleaning',
        serviceType: 'HVAC',
        status: 'SCHEDULED',
        scheduledStart: day(1, 9, 0),  // Tue 9 AM
        scheduledEnd: day(1, 12, 0),
        estimatedDurationMinutes: 180,
        priority: 1,
      },
      {
        customerId: customerIds[1],
        technicianId: techIds[3],
        title: 'Main Panel Upgrade',
        serviceType: 'Electrical',
        status: 'SCHEDULED',
        scheduledStart: day(2, 7, 0),  // Wed 7 AM
        scheduledEnd: day(2, 14, 0),
        estimatedDurationMinutes: 420,
        priority: 3,
      },
      // Unscheduled jobs
      {
        customerId: customerIds[0],
        technicianId: null,
        title: 'Bathroom Faucet Replacement',
        serviceType: 'Plumbing',
        status: 'ESTIMATE_SENT',
        scheduledStart: null,
        scheduledEnd: null,
        estimatedDurationMinutes: 60,
        priority: 0,
      },
      {
        customerId: customerIds[1],
        technicianId: null,
        title: 'Outdoor Lighting Install',
        serviceType: 'Electrical',
        status: 'ESTIMATE_PENDING',
        scheduledStart: null,
        scheduledEnd: null,
        estimatedDurationMinutes: 240,
        priority: 0,
      },
      {
        customerId: customerIds[0],
        technicianId: null,
        title: 'Drain Snaking — Kitchen',
        serviceType: 'Drain Cleaning',
        status: 'ESTIMATE_APPROVED',
        scheduledStart: null,
        scheduledEnd: null,
        estimatedDurationMinutes: 90,
        priority: 1,
      },
      {
        customerId: customerIds[1],
        technicianId: null,
        title: 'Annual HVAC Inspection',
        serviceType: 'HVAC',
        status: 'ESTIMATE_SENT',
        scheduledStart: null,
        scheduledEnd: null,
        estimatedDurationMinutes: 90,
        priority: 0,
      },
    ];

    const jobIds: string[] = [];
    for (const j of jobRows) {
      const jid = randomUUID();
      jobIds.push(jid);
      await migration.query(
        `INSERT INTO jobs (id, organization_id, customer_id, technician_id, title, service_type, status, scheduled_start, scheduled_end, estimated_duration_minutes, priority, address_line_1, address_line_2, city, region, postal_code, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now(), now())`,
        [
          jid, organizationId, j.customerId, j.technicianId, j.title, j.serviceType,
          j.status, j.scheduledStart, j.scheduledEnd, j.estimatedDurationMinutes,
          j.priority,
          j.customerId === customerIds[0] ? '1423 Oak Lane' : '890 Elm Street',
          j.customerId === customerIds[1] ? 'Apt 4B' : null,
          'Dallas', 'TX',
          j.customerId === customerIds[0] ? '75201' : '75202',
        ],
      );
    }
    console.log('  ✓ 8 jobs created (4 scheduled, 4 unscheduled)');

    // --- Leads -------------------------------------------------------------
    const leadIds = [randomUUID(), randomUUID(), randomUUID()];
    const leadRows = [
      {
        id: leadIds[0],
        source: 'VOICE_CALL',
        status: 'QUALIFIED',
        urgency: 'NORMAL',
        customerName: 'Maria Santos',
        customerPhone: '+12145552001',
        serviceType: 'HVAC',
        serviceDescription: 'AC not cooling properly, needs diagnostic',
        aiSummary: 'Customer reports AC unit running but not cooling. Unit is 8 years old. No prior service this season.',
        aiTranscript: 'AI: Thank you for calling Apex Home Services... Caller: Hi, my AC is running but it is not cooling the house...',
      },
      {
        id: leadIds[1],
        source: 'WEB_FORM',
        status: 'NEW',
        urgency: 'HIGH',
        customerName: 'John Abrams',
        customerPhone: '+12145552002',
        customerEmail: 'john@example.com',
        serviceType: 'Plumbing',
        serviceDescription: 'Water leaking from ceiling, possible pipe burst',
      },
      {
        id: leadIds[2],
        source: 'SMS',
        status: 'LOST',
        urgency: 'LOW',
        customerName: 'Linda Park',
        customerPhone: '+12145552003',
        serviceType: 'Electrical',
        serviceDescription: 'Looking for quote on ceiling fan install',
        aiSummary: 'Customer chose competitor with lower quote.',
      },
    ];

    for (const l of leadRows) {
      await migration.query(
        `INSERT INTO leads (id, organization_id, source, status, urgency, customer_name, customer_phone, customer_email, service_type, service_description, ai_summary, ai_transcript, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now(), now())`,
        [l.id, organizationId, l.source, l.status, l.urgency, l.customerName, l.customerPhone, l.customerEmail ?? null, l.serviceType, l.serviceDescription, l.aiSummary ?? null, l.aiTranscript ?? null],
      );
    }
    console.log('  ✓ 3 leads created');

    // --- Communications ----------------------------------------------------
    const commRows = [
      {
        customerId: customerIds[0],
        jobId: jobIds[0],
        channel: 'SMS',
        direction: 'OUTBOUND',
        type: 'APPOINTMENT_CONFIRMATION',
        subject: null,
        body: 'Your AC tune-up with Apex Home Services is confirmed for Monday at 8 AM. Mike will be your technician.',
        status: 'DELIVERED',
      },
      {
        customerId: customerIds[0],
        jobId: jobIds[0],
        channel: 'EMAIL',
        direction: 'OUTBOUND',
        type: 'APPOINTMENT_CONFIRMATION',
        subject: 'Your appointment is confirmed',
        body: 'Hello Patricia, your AC tune-up is scheduled for Monday 8 AM–10 AM. Technician: Mike Rodriguez.',
        status: 'DELIVERED',
      },
      {
        customerId: customerIds[1],
        jobId: jobIds[1],
        channel: 'SMS',
        direction: 'OUTBOUND',
        type: 'APPOINTMENT_CONFIRMATION',
        subject: null,
        body: 'Your water heater repair with Apex Home Services is confirmed for Monday at 1 PM.',
        status: 'SENT',
      },
      {
        customerId: customerIds[0],
        jobId: jobIds[0],
        channel: 'SMS',
        direction: 'OUTBOUND',
        type: 'APPOINTMENT_REMINDER',
        subject: null,
        body: 'Reminder: Mike from Apex Home Services arrives tomorrow at 8 AM for your AC tune-up.',
        status: 'DELIVERED',
      },
      {
        customerId: customerIds[1],
        jobId: null,
        channel: 'SMS',
        direction: 'INBOUND',
        type: 'MANUAL',
        subject: null,
        body: 'Do you also do water softener installation?',
        status: 'DELIVERED',
      },
      {
        customerId: customerIds[0],
        jobId: null,
        channel: 'EMAIL',
        direction: 'OUTBOUND',
        type: 'POST_JOB_FOLLOWUP',
        subject: 'How was your AC tune-up?',
        body: 'We hope your AC is running great! Would you mind leaving us a review?',
        status: 'SENT',
      },
    ];

    for (const c of commRows) {
      await migration.query(
        `INSERT INTO communications (id, organization_id, customer_id, job_id, channel, direction, type, subject, body, status, sent_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), now(), now())`,
        [randomUUID(), organizationId, c.customerId, c.jobId, c.channel, c.direction, c.type, c.subject, c.body, c.status],
      );
    }
    console.log('  ✓ 6 communications created');

    console.log(`\nSeed complete! Demo credentials:`);
    console.log(`  Email:    ${DEMO_EMAIL}`);
    console.log(`  Password: ${DEMO_PASSWORD}`);
    console.log(`  Org slug: ${orgSlug}`);
  } finally {
    migration.release();
    await migrationPool.end();
  }

  await identity.$disconnect();
}

main().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
