import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { SavingsService } from '../src/savings/savings.service';
import { createTestApp, registerUser, resetDatabase, type TestUser } from './helpers';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('savings plan, spending warnings and projects (e2e)', () => {
  let app: INestApplication;
  let user: TestUser;
  let now = new Date('2026-11-05T10:00:00+05:30');
  const http = () => request(app.getHttpServer());
  const savings = () => app.get(SavingsService);

  beforeAll(async () => {
    app = await createTestApp(() => now);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    user = await registerUser(app);
    now = new Date('2026-11-05T10:00:00+05:30');
  });

  const pairPhone = async () => {
    const code = (await http().post('/devices/pairing-codes').set(user.auth).expect(201)).body;
    const paired = (
      await http().post('/devices/pair').send({ code: code.code, deviceName: 'Pixel' }).expect(200)
    ).body;
    return { auth: { Authorization: `Bearer ${paired.deviceToken}` } };
  };

  /** A payment message for ₹`rupees` at the pinned time. */
  const sms = (rupees: number, over: Json = {}): Json => ({
    clientEventId: randomUUID(),
    senderId: 'VM-ICICIB',
    receivedAt: now.toISOString(),
    messageHash: randomUUID().replace(/-/g, ''),
    parsed: {
      direction: 'DEBIT',
      amountPaise: rupees * 100,
      merchant: `SHOP ${rupees}`,
      channel: 'SMS_BANK',
      confidence: 0.85,
      ...over,
    },
  });
  const pay = async (phone: { auth: Json }, event: Json) =>
    (await http().post('/ingest/sms').set(phone.auth).send(event).expect(200)).body as Json;

  /** ₹60,000 income and a ₹1,00,000 goal by April: ₹16,666.67 a month, leaving ₹43,333.33 to spend. */
  const setPlan = (extra: Json = {}) =>
    http()
      .patch('/me/settings')
      .set(user.auth)
      .send({
        monthlyIncomePaise: 6_000_000,
        savingsTargetPaise: 10_000_000,
        savingsDeadlineMonth: '2027-04',
        ...extra,
      })
      .expect(200);

  describe('settings', () => {
    it('keeps the savings plan and rejects nonsense', async () => {
      const res = await setPlan({ cycleStartDay: 5, alertSensitivity: 'EARLY' });
      expect(res.body).toMatchObject({
        monthlyIncomePaise: 6_000_000,
        savingsTargetPaise: 10_000_000,
        savingsDeadlineMonth: '2027-04',
        savingsSavedPaise: 0,
        cycleStartDay: 5,
        alertSensitivity: 'EARLY',
        alertEveryPayment: false,
      });
      for (const bad of [
        { cycleStartDay: 0 },
        { cycleStartDay: 32 },
        { alertSensitivity: 'LOUD' },
        { savingsDeadlineMonth: '2027-13' },
        { monthlyIncomePaise: -1 },
      ]) {
        await http().patch('/me/settings').set(user.auth).send(bad).expect(400);
      }
    });
  });

  describe('the monthly plan', () => {
    it('is null until an income is entered', async () => {
      expect(await savings().plan(user.id)).toBeNull();
    });

    it('works out the room after the savings amount, bills and EMIs', async () => {
      await setPlan();
      let plan = (await savings().plan(user.id))!;
      expect(plan.cycle).toMatchObject({ key: '2026-11', start: '2026-11-01', end: '2026-11-30' });
      expect(plan.saving).toMatchObject({ monthsLeft: 6, monthlyPaise: 1_666_667 });
      expect(plan.status.poolPaise).toBe(6_000_000 - 1_666_667);

      // a ₹4,500 bill due on the 5th and a ₹10,000 EMI loan both come out of the room
      await http()
        .post('/recurring')
        .set(user.auth)
        .send({
          kind: 'EXPENSE',
          name: 'Phone plan',
          frequency: 'MONTHLY',
          dueDay: 20,
          startDate: '2026-11-01',
          periods: [{ effectiveFrom: '2026-11-01', amountPaise: 450_000 }],
        })
        .expect(201);
      await http()
        .post('/loans')
        .set(user.auth)
        .send({
          name: 'Car loan',
          kind: 'EMI',
          emiPaise: 1_000_000,
          emiDueDay: 7,
          outstandingPaise: 50_000_000,
          outstandingAsOf: '2026-11-01',
          annualRateBps: 900,
          interestStartMonth: '2026-11-01',
        })
        .expect(201);
      plan = (await savings().plan(user.id))!;
      expect(plan.fixedBillsPaise).toBe(1_450_000);
      expect(plan.status.poolPaise).toBe(6_000_000 - 1_666_667 - 1_450_000);
    });

    it('counts what was already saved and a goal that is met', async () => {
      await setPlan({ savingsSavedPaise: 4_000_000 });
      expect((await savings().plan(user.id))!.saving).toMatchObject({ monthlyPaise: 1_000_000 });
      await setPlan({ savingsSavedPaise: 10_000_000 });
      expect((await savings().plan(user.id))!.saving).toMatchObject({
        done: true,
        monthlyPaise: 0,
      });
    });

    it('works without a savings target', async () => {
      await http()
        .patch('/me/settings')
        .set(user.auth)
        .send({ monthlyIncomePaise: 5_000_000 })
        .expect(200);
      const plan = (await savings().plan(user.id))!;
      expect(plan.saving).toBeNull();
      expect(plan.status.poolPaise).toBe(5_000_000);
    });

    it('leaves out one-offs, projects kept apart, bills and transfers, and counts projects that count', async () => {
      await setPlan();
      const phone = await pairPhone();
      await pay(phone, sms(1_000));
      const laptop = (await pay(phone, sms(2_000))).transactionId;
      const car = (await pay(phone, sms(3_000))).transactionId;
      const trip = (await pay(phone, sms(4_000))).transactionId;
      expect((await savings().plan(user.id))!.status.spentPaise).toBe(1_000_000);

      await http()
        .patch(`/transactions/${laptop}`)
        .set(user.auth)
        .send({ oneOff: true })
        .expect(200);
      expect((await savings().plan(user.id))!.status.spentPaise).toBe(800_000);

      const carProject = (
        await http()
          .post('/projects')
          .set(user.auth)
          .send({ name: 'Car', kind: 'PURCHASE' })
          .expect(201)
      ).body;
      const tripProject = (
        await http()
          .post('/projects')
          .set(user.auth)
          .send({ name: 'Goa', kind: 'TRIP', countsTowardBudget: true })
          .expect(201)
      ).body;
      await http()
        .patch(`/transactions/${car}`)
        .set(user.auth)
        .send({ projectId: carProject.id })
        .expect(200);
      await http()
        .patch(`/transactions/${trip}`)
        .set(user.auth)
        .send({ projectId: tripProject.id })
        .expect(200);
      // rent (₹1,000) and the trip (₹4,000, counts) stay; the laptop (one-off) and car (apart) leave
      expect((await savings().plan(user.id))!.status.spentPaise).toBe(500_000);
    });
  });

  describe('spending warnings on captured payments', () => {
    it('warns once per level, the highest one when several are crossed, and never twice', async () => {
      await setPlan({ alertSensitivity: 'BALANCED' });
      const phone = await pairPhone();

      // ₹10,000 of ₹43,333: 23% used
      expect((await pay(phone, sms(10_000))).warning).toBeNull();

      // ₹33,000 in all: 76% used
      const heads = await pay(phone, sms(23_000));
      expect(heads.warning).toMatchObject({
        id: '2026-11:headsUp',
        level: 'headsUp',
        title: 'Spending a little faster than planned',
      });
      expect(heads.warning.body).toContain('76%');

      // still the same level: nothing more
      expect((await pay(phone, sms(1_000))).warning).toBeNull();

      // ₹41,000 in all (94%): close
      expect((await pay(phone, sms(7_000))).warning).toMatchObject({ level: 'close' });

      // past the room
      const over = await pay(phone, sms(5_000));
      expect(over.warning).toMatchObject({ level: 'over' });
      expect(over.warning.body).toContain('over your ₹43,333 room');

      // a retry of the same message is the same payment and says nothing
      const again = sms(5_000);
      await pay(phone, again);
      const retry = await pay(phone, again);
      expect(retry.deduped).toBe(true);
      expect(retry.warning).toBeNull();
    });

    it('says nothing when warnings are off, for money coming in, or without a plan', async () => {
      const phone = await pairPhone();
      expect((await pay(phone, sms(90_000))).warning).toBeNull(); // no plan yet

      await setPlan({ alertSensitivity: 'OFF' });
      expect((await pay(phone, sms(60_000))).warning).toBeNull();

      await setPlan({ alertSensitivity: 'BALANCED' });
      const credit = await pay(phone, sms(70_000, { direction: 'CREDIT', merchant: 'SALARY' }));
      expect(credit.warning).toBeNull();
    });

    it('warns on every payment near the limit when the person asks for it', async () => {
      await setPlan({ alertSensitivity: 'BALANCED', alertEveryPayment: true });
      const phone = await pairPhone();
      expect((await pay(phone, sms(10_000))).warning).toBeNull();
      expect((await pay(phone, sms(23_000))).warning).toMatchObject({ level: 'headsUp' });
      // the same level again would normally be silent
      expect((await pay(phone, sms(1_000))).warning).toMatchObject({ level: 'headsUp' });
    });

    it('starts again in the next cycle and reminds a week after going over', async () => {
      await setPlan();
      const phone = await pairPhone();
      expect((await pay(phone, sms(44_000))).warning).toMatchObject({ level: 'over' });

      now = new Date('2026-11-09T10:00:00+05:30');
      expect((await pay(phone, sms(2_000))).warning).toBeNull(); // only four days later

      now = new Date('2026-11-14T10:00:00+05:30'); // a week on, with ₹5,000 more spent
      const reminder = await pay(phone, sms(3_000, { merchant: 'MORE' }));
      expect(reminder.warning).toMatchObject({ level: 'over' });

      now = new Date('2026-12-02T10:00:00+05:30');
      expect((await pay(phone, sms(44_500))).warning).toMatchObject({
        id: '2026-12:over',
        level: 'over',
      });
    });

    it('re-arms a level after spending comes back down', async () => {
      await setPlan();
      const phone = await pairPhone();
      const big = await pay(phone, sms(40_000));
      expect(big.warning).toMatchObject({ level: 'close' });
      await http()
        .patch(`/transactions/${big.transactionId}`)
        .set(user.auth)
        .send({ oneOff: true })
        .expect(200);
      expect((await pay(phone, sms(1_000))).warning).toBeNull(); // back to ok, remembered as ok
      expect((await pay(phone, sms(40_000, { merchant: 'AGAIN' }))).warning).toMatchObject({
        level: 'close',
      });
    });
  });

  describe('projects', () => {
    const makeProject = async (body: Json) =>
      (await http().post('/projects').set(user.auth).send(body).expect(201)).body as Json;

    it('keeps budgets and stages, and checks the dates', async () => {
      const project = await makeProject({
        name: 'New home',
        kind: 'BUILD',
        budgetPaise: 90_000_000,
        stages: [
          { name: 'Foundation', budgetPaise: 8_000_000, committedPaise: 7_500_000 },
          { name: 'Painting' },
        ],
      });
      expect(project).toMatchObject({
        name: 'New home',
        kind: 'BUILD',
        status: 'ACTIVE',
        autoTagByDate: false,
        countsTowardBudget: false,
        stages: [
          { name: 'Foundation', budgetPaise: 8_000_000, committedPaise: 7_500_000 },
          { name: 'Painting' },
        ],
      });
      await http()
        .post('/projects')
        .set(user.auth)
        .send({ name: 'x', startDate: '2027-03-10', endDate: '2027-03-01' })
        .expect(400);
      await http()
        .post('/projects')
        .set(user.auth)
        .send({ name: 'x', autoTagByDate: true })
        .expect(400);
      await http().post('/projects').set(user.auth).send({ name: '' }).expect(400);
    });

    it('tags a transaction with a project and stage, and refuses another person’s project', async () => {
      const project = await makeProject({ name: 'Car' });
      const phone = await pairPhone();
      const paid = (await pay(phone, sms(500))).transactionId;
      const tagged = await http()
        .patch(`/transactions/${paid}`)
        .set(user.auth)
        .send({ projectId: project.id, projectStage: 'Fuel' })
        .expect(200);
      expect(tagged.body).toMatchObject({ projectId: project.id, projectStage: 'Fuel' });

      const other = await registerUser(app, 'other@example.com');
      const theirs = (
        await http().post('/projects').set(other.auth).send({ name: 'Theirs' }).expect(201)
      ).body;
      await http()
        .patch(`/transactions/${paid}`)
        .set(user.auth)
        .send({ projectId: theirs.id })
        .expect(400);
    });

    it('tags captured payments by date when exactly one trip is tagging automatically', async () => {
      const trip = await makeProject({
        name: 'Goa',
        kind: 'TRIP',
        startDate: '2026-11-04',
        endDate: '2026-11-08',
        autoTagByDate: true,
      });
      const phone = await pairPhone();
      const inside = (await pay(phone, sms(700))).transactionId;
      const tagged = (await http().get(`/transactions/${inside}`).set(user.auth).expect(200)).body;
      expect(tagged.projectId).toBe(trip.id);

      // an overlapping second trip means there is no obvious answer, so it stays untagged
      await makeProject({
        name: 'Work trip',
        kind: 'TRIP',
        startDate: '2026-11-05',
        endDate: '2026-11-06',
        autoTagByDate: true,
      });
      const clash = (await pay(phone, sms(800))).transactionId;
      expect(
        (await http().get(`/transactions/${clash}`).set(user.auth).expect(200)).body.projectId,
      ).toBeNull();
    });

    it('keeps the people, shared expenses and settlements of a trip, and can clear them', async () => {
      const me = randomUUID();
      const ravi = randomUUID();
      const group = {
        participants: [
          { id: me, name: 'Ashwin', isOwner: true },
          { id: ravi, name: 'Ravi', vpa: 'ravi@okbank' },
        ],
        expenses: [
          {
            id: randomUUID(),
            date: '2027-03-10',
            title: 'Dinner',
            totalPaise: 90_000,
            payers: [{ participantId: me, paidPaise: 90_000 }],
            splitMode: 'EQUAL',
            shares: [
              { participantId: me, weight: 1 },
              { participantId: ravi, weight: 1 },
            ],
          },
        ],
        settlements: [],
      };
      const trip = await makeProject({ name: 'Goa', kind: 'TRIP', group });
      expect(trip.group).toMatchObject({
        participants: [
          { name: 'Ashwin', isOwner: true },
          { name: 'Ravi', vpa: 'ravi@okbank' },
        ],
        expenses: [{ title: 'Dinner', totalPaise: 90_000, splitMode: 'EQUAL' }],
        settlements: [],
      });

      const stored = (await http().get(`/projects/${trip.id}`).set(user.auth).expect(200)).body;
      expect(stored.group.expenses).toHaveLength(1);

      const settled = {
        ...group,
        settlements: [
          {
            id: randomUUID(),
            date: '2027-03-12',
            fromId: ravi,
            toId: me,
            amountPaise: 45_000,
            method: 'UPI',
          },
        ],
      };
      const patched = await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({ group: settled })
        .expect(200);
      expect(patched.body.group.settlements).toHaveLength(1);

      const cleared = await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({ group: null })
        .expect(200);
      expect(cleared.body.group).toBeNull();

      // a group needs people, and an expense needs a payer, a method and a date
      await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({ group: { ...group, participants: [] } })
        .expect(400);
      await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({ group: { ...group, expenses: [{ ...group.expenses[0], payers: [] }] } })
        .expect(400);
      await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({ group: { ...group, expenses: [{ ...group.expenses[0], splitMode: 'GUESS' }] } })
        .expect(400);
      await http()
        .patch(`/projects/${trip.id}`)
        .set(user.auth)
        .send({
          group: { ...group, settlements: [{ ...settled.settlements[0], method: 'BITCOIN' }] },
        })
        .expect(400);
    });

    it('lets a phone list active projects and tag a payment, but nothing else about them', async () => {
      const phone = await pairPhone();
      const home = await makeProject({
        name: 'New home',
        kind: 'BUILD',
        stages: [{ name: 'Foundation' }, { name: 'Painting' }],
      });
      await makeProject({ name: 'Old trip', kind: 'TRIP', status: 'CLOSED' });
      const list = await http().get('/phone/projects').set(phone.auth).expect(200);
      expect(list.body.items).toEqual([
        { id: home.id, name: 'New home', kind: 'BUILD', stages: ['Foundation', 'Painting'] },
      ]);

      const paid = (await pay(phone, sms(900))).transactionId;
      await http()
        .post(`/phone/transactions/${paid}/project`)
        .set(phone.auth)
        .send({ projectId: home.id, stage: 'Foundation' })
        .expect(200);
      expect((await http().get(`/transactions/${paid}`).set(user.auth)).body).toMatchObject({
        projectId: home.id,
        projectStage: 'Foundation',
      });
      // choosing none clears the stage too
      await http()
        .post(`/phone/transactions/${paid}/project`)
        .set(phone.auth)
        .send({ projectId: null })
        .expect(200);
      expect((await http().get(`/transactions/${paid}`).set(user.auth)).body).toMatchObject({
        projectId: null,
        projectStage: null,
      });

      await http().post(`/phone/transactions/${paid}/project`).set(phone.auth).send({}).expect(400);
      // a phone cannot read or write projects through the general routes
      await http().get('/projects').set(phone.auth).expect(401);
      await http().post('/projects').set(phone.auth).send({ name: 'x' }).expect(401);
      // another account's project is refused
      const other = await registerUser(app, 'someone-else@example.com');
      const theirs = (
        await http().post('/projects').set(other.auth).send({ name: 'Theirs' }).expect(201)
      ).body;
      await http()
        .post(`/phone/transactions/${paid}/project`)
        .set(phone.auth)
        .send({ projectId: theirs.id })
        .expect(400);
    });

    it('syncs projects between devices and keeps them out of other accounts', async () => {
      const id = randomUUID();
      const editedAt = '2026-11-05T10:00:00+05:30';
      const res = await http()
        .post('/sync/push')
        .set(user.auth)
        .send({
          deviceId: randomUUID(),
          ops: [
            {
              entity: 'project',
              op: 'upsert',
              id,
              editedAt,
              baseVersion: 0,
              data: { id, name: 'Synced home', kind: 'BUILD', stages: [{ name: 'Land' }] },
            },
          ],
        })
        .expect(200);
      expect(JSON.stringify(res.body)).not.toContain('error');

      const mine = (await http().get('/projects').set(user.auth).expect(200)).body as Json[];
      expect(mine.map((p) => p.name)).toEqual(['Synced home']);
      const other = await registerUser(app, 'someone@example.com');
      expect((await http().get('/projects').set(other.auth).expect(200)).body).toEqual([]);
    });
  });
});
