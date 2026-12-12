import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { TicketsService } from './tickets.service';
import type { Sql } from 'postgres';
import type { ConfigService } from '@nestjs/config';
import type { AdminSession } from '../auth/session.service';
import type { MediaService } from '../domain/media.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { EmailService } from '../citizens/email.service';
import type { Env } from '../config/env';
import type { AdminAuditService } from './admin-audit.service';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  ROUTING_ADMIN_NAME_MAX_LENGTH,
  ROUTING_REASON_NOT_RECORDED,
} from '../db/schema';
import type { OperationalPriorityService } from '../domain/operational-priority.service';

const MEO_OFFICER = {
  accountType: 'PERSONNEL',
  isFocal: false,
  office: 'MEO',
} as Pick<AdminSession, 'accountType' | 'isFocal' | 'office'>;
const MDRRMO_SUPERVISOR = {
  accountType: 'PERSONNEL',
  isFocal: false,
  office: 'MDRRMO',
} as Pick<AdminSession, 'accountType' | 'isFocal' | 'office'>;
const SYSTEM_ADMIN = {
  accountType: 'SYSTEM_ADMIN',
  isFocal: false,
  office: null,
} as Pick<AdminSession, 'accountType' | 'isFocal' | 'office'>;

describe('parseTicketQuery category filter', () => {
  const sql = jest.fn() as unknown as Sql;
  const service = new TicketsService(
    sql,
    {} as MediaService,
    {} as NotificationsService,
    {} as EmailService,
    {} as ConfigService<Env, true>,
    {} as AdminAuditService,
    {} as OperationalPriorityService,
  );

  it.each([
    'Localized Flooding',
    'Pothole / Road Surface Damage',
    'Other Minor Infrastructure Hazard',
  ])('accepts a known current category %s', (category) => {
    expect(service.parseTicketQuery({ category }, MEO_OFFICER).category).toBe(
      category,
    );
  });

  it.each(['Flooding', 'Pothole', 'Other'])(
    'still accepts a legacy category %s, so historical tickets stay filterable',
    (category) => {
      expect(service.parseTicketQuery({ category }, MEO_OFFICER).category).toBe(
        category,
      );
    },
  );

  it('rejects an unknown category', () => {
    expect(
      service.parseTicketQuery({ category: 'Not A Real Category' }, MEO_OFFICER)
        .category,
    ).toBeUndefined();
  });

  it('defaults to undefined when category is absent', () => {
    expect(service.parseTicketQuery({}, MEO_OFFICER).category).toBeUndefined();
  });
});

describe('parseTicketQuery office scoping', () => {
  const sql = jest.fn() as unknown as Sql;
  const service = new TicketsService(
    sql,
    {} as MediaService,
    {} as NotificationsService,
    {} as EmailService,
    {} as ConfigService<Env, true>,
    {} as AdminAuditService,
    {} as OperationalPriorityService,
  );

  it('clamps an officer to their own office regardless of the query param', () => {
    expect(service.parseTicketQuery({}, MEO_OFFICER).office).toBe('MEO');
    expect(
      service.parseTicketQuery({ office: 'MDRRMO' }, MEO_OFFICER).office,
    ).toBe('MEO');
    expect(
      service.parseTicketQuery({ office: 'all' }, MEO_OFFICER).office,
    ).toBe('MEO');
  });

  it('clamps a supervisor to their own office regardless of the query param', () => {
    expect(
      service.parseTicketQuery({ office: 'MEO' }, MDRRMO_SUPERVISOR).office,
    ).toBe('MDRRMO');
  });

  // Batch 1 (five-role RBAC): system_admin no longer has routine
  // operational access — resolveOfficeScope now rejects it outright rather
  // than widening to city-wide or honoring a requested office.
  it('rejects a system admin outright rather than defaulting to city-wide', () => {
    expect(() => service.parseTicketQuery({}, SYSTEM_ADMIN)).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a system admin even when a specific office is requested', () => {
    expect(() =>
      service.parseTicketQuery({ office: 'MDRRMO' }, SYSTEM_ADMIN),
    ).toThrow(ForbiddenException);
  });
});

describe('parseTicketQuery disputed filter', () => {
  const sql = jest.fn() as unknown as Sql;
  const service = new TicketsService(
    sql,
    {} as MediaService,
    {} as NotificationsService,
    {} as EmailService,
    {} as ConfigService<Env, true>,
    {} as AdminAuditService,
    {} as OperationalPriorityService,
  );

  it('parses disputed=true', () => {
    expect(
      service.parseTicketQuery({ disputed: 'true' }, MEO_OFFICER).disputed,
    ).toBe(true);
  });

  it('defaults to undefined (unfiltered) when absent, matching the overdue-boolean convention', () => {
    expect(service.parseTicketQuery({}, MEO_OFFICER).disputed).toBeUndefined();
  });

  it('treats any non-"true" value as unfiltered', () => {
    expect(
      service.parseTicketQuery({ disputed: 'false' }, MEO_OFFICER).disputed,
    ).toBeUndefined();
  });
});

// Manuscript revision Phase 2, step 2a (handoff Decision 13): the
// "Needs category review" queue filter, same strict-"true" shape as disputed.
describe('parseTicketQuery categoryReview filter', () => {
  const sql = jest.fn() as unknown as Sql;
  const service = new TicketsService(
    sql,
    {} as MediaService,
    {} as NotificationsService,
    {} as EmailService,
    {} as ConfigService<Env, true>,
    {} as AdminAuditService,
    {} as OperationalPriorityService,
  );

  it('parses categoryReview=true', () => {
    expect(
      service.parseTicketQuery({ categoryReview: 'true' }, MEO_OFFICER)
        .categoryReview,
    ).toBe(true);
  });

  it('defaults to undefined (unfiltered) when absent', () => {
    expect(
      service.parseTicketQuery({}, MEO_OFFICER).categoryReview,
    ).toBeUndefined();
  });

  it('treats any non-"true" value as unfiltered', () => {
    for (const value of ['false', '1', 'TRUE', 'yes', '']) {
      expect(
        service.parseTicketQuery({ categoryReview: value }, MEO_OFFICER)
          .categoryReview,
      ).toBeUndefined();
    }
  });

  it('leaves the other filters alone when set', () => {
    const filters = service.parseTicketQuery(
      { categoryReview: 'true', status: 'all' },
      MEO_OFFICER,
    );
    expect(filters.status).toBe('all');
    expect(filters.office).toBe('MEO');
    expect(filters.disputed).toBeUndefined();
  });
});

describe('cross-office access to single-resource ticket endpoints', () => {
  function makeService(rows: unknown[][]) {
    let i = 0;
    const sql = ((..._args: unknown[]) => {
      return {
        then(resolve: (v: unknown) => void) {
          void Promise.resolve(rows[i++] ?? []).then(resolve);
        },
      };
    }) as unknown as Sql;
    (
      sql as unknown as {
        begin: (cb: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
      }
    ).begin = (cb) => cb(sql);
    Object.assign(sql, {
      savepoint: (cb: (sp: Sql) => Promise<unknown>) => cb(sql),
    });
    return new TicketsService(
      sql,
      {} as MediaService,
      {} as NotificationsService,
      {} as EmailService,
      {} as ConfigService<Env, true>,
      {} as AdminAuditService,
      {} as OperationalPriorityService,
    );
  }

  it("rejects ticket detail for an officer viewing another office's ticket", async () => {
    const service = makeService([
      [{ id: 1, assigned_office: 'MDRRMO' }], // ticket lookup
    ]);
    await expect(service.getTicketDetail(1, MEO_OFFICER)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it("allows ticket detail for an officer viewing their own office's ticket", async () => {
    const service = makeService([
      [{ id: 1, assigned_office: 'MEO' }], // ticket lookup
      [], // reports
      [], // status_history
      [], // office_reassignments
    ]);
    const detail = await service.getTicketDetail(1, MEO_OFFICER);
    expect(detail?.ticket.assigned_office).toBe('MEO');
  });

  // Batch 1 (five-role RBAC): system_admin no longer has routine
  // operational access — assertOfficeAccess now rejects it outright rather
  // than bypassing the office check.
  it('rejects a system admin from viewing ticket detail — no more city-wide bypass', async () => {
    const service = makeService([[{ id: 1, assigned_office: 'MDRRMO' }]]);
    await expect(service.getTicketDetail(1, SYSTEM_ADMIN)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('computes direct_responsibility from category per the manuscript-aligned routing table', async () => {
    const direct = await makeService([
      [{ id: 1, assigned_office: 'MEO', category: 'Pothole' }],
      [],
      [],
      [],
      [],
    ]).getTicketDetail(1, MEO_OFFICER);
    expect(direct?.ticket.direct_responsibility).toBe(true);

    const referral = await makeService([
      [{ id: 2, assigned_office: 'MEO', category: 'Leaking Pipe' }],
      [],
      [],
      [],
      [],
    ]).getTicketDetail(2, MEO_OFFICER);
    expect(referral?.ticket.direct_responsibility).toBe(false);
  });

  it('maps referral audit events into the referrals array, never as live state', async () => {
    const service = makeService([
      [{ id: 3, assigned_office: 'MEO', category: 'Uncollected Garbage' }], // ticket lookup
      [], // reports
      [], // status_history
      [], // office_reassignments
      [
        {
          metadata: { agency: 'MENRO', note: 'Called 8/15' },
          actor_name: 'Jane Doe',
          created_at: '2026-08-15T00:00:00.000Z',
        },
      ], // referral audit events
    ]);
    const detail = await service.getTicketDetail(3, MEO_OFFICER);
    expect(detail?.referrals).toEqual([
      {
        agency: 'MENRO',
        note: 'Called 8/15',
        admin_name: 'Jane Doe',
        referred_at: '2026-08-15T00:00:00.000Z',
      },
    ]);
  });

  // Manuscript revision Phase 3, step 3g: every citizen's answer, counted,
  // with type, reason and time only (Ticket Detail shows no reporter
  // identity, so the answers carry none).
  it('returns the citizen feedback summary: confirmed and disputed counts plus every answer', async () => {
    const responses = [
      {
        feedback_type: 'CONFIRMED',
        reason: null,
        created_at: '2026-10-01T00:00:00.000Z',
      },
      {
        feedback_type: 'DISPUTED',
        reason: 'Still there',
        created_at: '2026-10-02T00:00:00.000Z',
      },
      {
        feedback_type: 'CONFIRMED',
        reason: null,
        created_at: '2026-10-03T00:00:00.000Z',
      },
    ];
    const service = makeService([
      [{ id: 5, assigned_office: 'MEO', merged_into_ticket_id: null }], // ticket lookup
      [], // reports
      [], // status_history
      [], // office_reassignments
      [], // referral audit events
      [], // correction audit events
      [], // tickets merged into this one
      responses, // resolution_feedback
    ]);
    const detail = await service.getTicketDetail(5, MEO_OFFICER);
    expect(detail?.citizenFeedback).toEqual({
      confirmed: 2,
      disputed: 1,
      responses,
    });
    for (const response of detail!.citizenFeedback.responses) {
      expect(Object.keys(response).sort()).toEqual([
        'created_at',
        'feedback_type',
        'reason',
      ]);
    }
  });

  // Manuscript revision Phase 4, step 4a: the ticket's severity is the
  // median of its member reports; each report keeps its own.
  it('returns the ticket severity as the median of its reports, each report keeping its own', async () => {
    const reports = [
      { id: 1, citizen_severity: 'Low' },
      { id: 2, citizen_severity: 'Critical' },
      { id: 3, citizen_severity: 'High' },
    ];
    const service = makeService([
      [{ id: 8, assigned_office: 'MEO', merged_into_ticket_id: null }], // ticket lookup
      reports,
    ]);
    const detail = await service.getTicketDetail(8, MEO_OFFICER);
    expect(detail?.severity).toEqual({
      factor: 0.75,
      label: 'High',
      memberCount: 3,
    });
    expect(detail?.reports.map((r) => r.citizen_severity)).toEqual([
      'Low',
      'Critical',
      'High',
    ]);
  });

  it('the priority breakdown uses the exact median factor (Medium + High -> 0.625)', async () => {
    const service = makeService([
      [
        {
          barangay_id: 1,
          created_at: new Date().toISOString(),
          assigned_office: 'MEO',
          member_severities: ['High', 'Medium'],
          active_barangay_count: 0,
          max_active_barangay_count: 0,
        },
      ],
    ]);
    const context = await service.getTicketPriorityContext(8, MEO_OFFICER);
    expect(context?.breakdown).toMatchObject({
      severity: 'High',
      severityFactor: 0.625,
      severityContribution: 0.3125,
      priorityIndex: 32,
    });
  });

  it('a ticket nobody answered has an empty citizen feedback summary', async () => {
    const service = makeService([
      [{ id: 6, assigned_office: 'MEO', merged_into_ticket_id: null }],
    ]);
    const detail = await service.getTicketDetail(6, MEO_OFFICER);
    expect(detail?.citizenFeedback).toEqual({
      confirmed: 0,
      disputed: 0,
      responses: [],
    });
  });

  it("rejects a status advance on another office's ticket", async () => {
    const service = makeService([
      [{ status: 'Reported', assigned_office: 'MDRRMO' }], // ticket lookup
    ]);
    await expect(
      service.advanceStatus(
        1,
        MEO_OFFICER as AdminSession,
        undefined,
        undefined,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects resolution notes over TICKET_RESOLUTION_NOTES_MAX_LENGTH', async () => {
    const service = makeService([
      [{ status: 'In Progress', assigned_office: 'MEO', category: 'Flooding' }], // ticket lookup
    ]);
    await expect(
      service.advanceStatus(
        1,
        MEO_OFFICER as AdminSession,
        'x'.repeat(2001),
        undefined,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects reassigning a ticket that is not the acting admin's own office", async () => {
    const service = makeService([
      [
        {
          assigned_office: 'MDRRMO',
          status: 'Reported',
          active_work_orders: 0,
        },
      ], // locked ticket
    ]);
    await expect(
      service.reassignOffice(
        1,
        MEO_OFFICER as AdminSession,
        'MEO',
        'Belongs to MEO.',
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('admin audit logging for ticket mutations', () => {
  // sql.begin just runs the callback against the same fake client — no real
  // transaction semantics needed, mirroring moderation.service.spec.ts's
  // makeFakeSql. logInPgTx is a mocked AdminAuditService method, not a
  // tagged-template call, so it never consumes a slot from `rows`.
  function makeService(rows: unknown[][]) {
    let i = 0;
    const sql = ((..._args: unknown[]) => {
      return {
        then(resolve: (v: unknown) => void) {
          void Promise.resolve(rows[i++] ?? []).then(resolve);
        },
      };
    }) as unknown as Sql;
    (
      sql as unknown as {
        begin: (cb: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
      }
    ).begin = (cb) => cb(sql);
    Object.assign(sql, {
      savepoint: (cb: (sp: Sql) => Promise<unknown>) => cb(sql),
    });
    const logInPgTx = jest.fn().mockResolvedValue(undefined);
    const audit = { logInPgTx } as unknown as AdminAuditService;
    const createInTx = jest.fn();
    const sendReportRejected = jest.fn().mockResolvedValue(undefined);
    const service = new TicketsService(
      sql,
      {} as MediaService,
      { createInTx } as unknown as NotificationsService,
      { sendReportRejected } as unknown as EmailService,
      {
        get: jest.fn().mockReturnValue('https://porac.example'),
      } as unknown as ConfigService<Env, true>,
      audit,
      {} as OperationalPriorityService,
    );
    return { service, logInPgTx, createInTx, sendReportRejected };
  }

  it('logs ticket_status_advanced inside the same transaction as the status change', async () => {
    const { service, logInPgTx } = makeService([
      [{ status: 'Reported', assigned_office: 'MEO', category: 'Flooding' }], // ticket lookup
      [{}], // UPDATE tickets
      [{}], // INSERT status_history
      [], // citizenRows (no notification recipients)
    ]);

    await service.advanceStatus(
      7,
      MEO_OFFICER as AdminSession,
      undefined,
      undefined,
    );

    expect(logInPgTx).toHaveBeenCalledTimes(1);
    const [, input] = logInPgTx.mock.calls[0];
    expect(input.actionType).toBe('ticket_status_advanced');
    expect(input.targetType).toBe('ticket');
    expect(input.targetId).toBe(7);
    expect(input.metadata).toEqual({ from: 'Reported', to: 'Under Review' });
  });

  // Regression guard for the advanceStatus race: two requests reading the
  // same starting status can no longer both succeed. The UPDATE is now
  // guarded on the status this request actually read (WHERE status =
  // <expected>) — a second, stale request finds that row already moved and
  // its UPDATE matches zero rows, which is what `count: 0` simulates here.
  it('rejects a stale advance when another request already changed the status, before any status_history/audit/notification write', async () => {
    const { service, logInPgTx, createInTx } = makeService([
      // Under Review -> In Progress: an ordinary ladder step (resolving has
      // its own locked flow, covered in ticket-resolution.spec.ts).
      [
        {
          status: 'Under Review',
          assigned_office: 'MEO',
          category: 'Flooding',
        },
      ], // ticket lookup
      Object.assign([], { count: 0 }), // UPDATE tickets — 0 rows matched, another request already advanced it
    ]);

    await expect(
      service.advanceStatus(
        7,
        MEO_OFFICER as AdminSession,
        undefined,
        undefined,
      ),
    ).rejects.toThrow(ConflictException);

    // The conflict must short-circuit before every write that follows the
    // UPDATE in the same transaction — no status_history row (there is no
    // third mocked row for it to consume), no audit event, no notification.
    expect(logInPgTx).not.toHaveBeenCalled();
    expect(createInTx).not.toHaveBeenCalled();
  });

  it('logs ticket_reassigned, with the reason, inside the same transaction as the reassignment', async () => {
    const { service, logInPgTx } = makeService([
      [
        {
          assigned_office: 'MEO',
          category: 'Pothole',
          status: 'Under Review',
          merged_into_ticket_id: null,
          active_work_orders: 0,
        },
      ], // locked ticket
      [{}], // UPDATE tickets
      [{}], // INSERT office_reassignments
      [{}], // INSERT routing_actions
    ]);

    await service.reassignOffice(
      9,
      MEO_OFFICER as AdminSession,
      'MDRRMO',
      '  Drainage belongs to MDRRMO  ',
    );

    expect(logInPgTx).toHaveBeenCalledTimes(1);
    const [, input] = logInPgTx.mock.calls[0] as [
      unknown,
      { actionType: string; targetId: number; metadata: unknown },
    ];
    expect(input.actionType).toBe('ticket_reassigned');
    expect(input.targetId).toBe(9);
    expect(input.metadata).toEqual({
      from: 'MEO',
      to: 'MDRRMO',
      reason: 'Drainage belongs to MDRRMO',
    });
  });

  // Manuscript revision Phase 5, step 5a (Decision 10): Focal may Reassign
  // or Refer any office's ticket, but only while it is still Reported with
  // no active Work Order — after that the responsible office handles it.
  const FOCAL = {
    accountType: 'PERSONNEL',
    isFocal: true,
    office: 'MDRRMO',
  } as AdminSession;
  const REPORTED = {
    status: 'Reported',
    assigned_office: 'MEO',
    category: 'Pothole',
    merged_into_ticket_id: null,
    active_work_orders: 0,
  };

  it('allows Focal to reassign a Reported ticket with no active work order', async () => {
    const { service, logInPgTx } = makeService([
      [REPORTED], // locked ticket
      [{}], // UPDATE tickets
      [{}], // INSERT office_reassignments
      [{}], // INSERT routing_actions
    ]);

    const result = await service.reassignOffice(
      11,
      FOCAL,
      'MDRRMO',
      'Flood report.',
    );
    expect(result).toEqual({ assignedOffice: 'MDRRMO' });
    expect(logInPgTx).toHaveBeenCalledTimes(1);
    expect(logInPgTx.mock.calls[0][1].actionType).toBe('ticket_reassigned');
  });

  it.each(['Under Review', 'In Progress', 'Resolved', 'Rejected'])(
    'refuses Focal reassigning or referring a ticket that is %s (403)',
    async (status) => {
      for (const act of [
        (s: TicketsService) => s.reassignOffice(12, FOCAL, 'MDRRMO', 'Flood.'),
        (s: TicketsService) =>
          s.logReferral(12, FOCAL, 'DPWH', 'National road.'),
      ]) {
        const { service, logInPgTx } = makeService([
          [{ ...REPORTED, status }],
          [], // latest routing action (Refer only)
        ]);
        await expect(act(service)).rejects.toThrow(
          new ForbiddenException(
            `Focal Personnel can only reassign or refer a ticket while it is still Reported; Ticket #12 is ${status}. The responsible office handles routing from here.`,
          ),
        );
        expect(logInPgTx).not.toHaveBeenCalled();
      }
    },
  );

  it('refuses Focal reassigning or referring a Reported ticket with an active work order (403)', async () => {
    for (const act of [
      (s: TicketsService) => s.reassignOffice(13, FOCAL, 'MDRRMO', 'Flood.'),
      (s: TicketsService) => s.logReferral(13, FOCAL, 'DPWH', 'National road.'),
    ]) {
      const { service, logInPgTx } = makeService([
        [{ ...REPORTED, active_work_orders: 1 }],
        [],
      ]);
      await expect(act(service)).rejects.toThrow(
        new ForbiddenException(
          'Focal Personnel can only reassign or refer a ticket before work starts; Ticket #13 has an active Work Order. The responsible office handles routing from here.',
        ),
      );
      expect(logInPgTx).not.toHaveBeenCalled();
    }
  });

  it.each(['Reported', 'Under Review', 'In Progress', 'Resolved'])(
    'lets the responsible office reassign and refer its own %s ticket',
    async (status) => {
      const reassign = makeService([
        [{ ...REPORTED, status }],
        [{}],
        [{}],
        [{}],
      ]);
      await expect(
        reassign.service.reassignOffice(
          14,
          MEO_OFFICER as AdminSession,
          'MDRRMO',
          'Flooding.',
        ),
      ).resolves.toEqual({ assignedOffice: 'MDRRMO' });

      const refer = makeService([[{ ...REPORTED, status }], [], [{}]]);
      await expect(
        refer.service.logReferral(
          14,
          MEO_OFFICER as AdminSession,
          'DPWH',
          'National road.',
        ),
      ).resolves.toBeUndefined();
      expect(refer.logInPgTx).toHaveBeenCalledTimes(1);
    },
  );

  it('refuses the responsible office on a Rejected ticket (409)', async () => {
    for (const act of [
      (s: TicketsService) =>
        s.reassignOffice(15, MEO_OFFICER as AdminSession, 'MDRRMO', 'Flood.'),
      (s: TicketsService) =>
        s.logReferral(15, MEO_OFFICER as AdminSession, 'DPWH', 'Road.'),
    ]) {
      const { service, logInPgTx } = makeService([
        [{ ...REPORTED, status: 'Rejected' }],
        [],
      ]);
      await expect(act(service)).rejects.toThrow(
        new ConflictException(
          'Ticket #15 is Rejected and can no longer be reassigned or referred.',
        ),
      );
      expect(logInPgTx).not.toHaveBeenCalled();
    }
  });

  it('refuses the responsible office while a Work Order is pending or in progress (409)', async () => {
    for (const act of [
      (s: TicketsService) =>
        s.reassignOffice(16, MEO_OFFICER as AdminSession, 'MDRRMO', 'Flood.'),
      (s: TicketsService) =>
        s.logReferral(16, MEO_OFFICER as AdminSession, 'DPWH', 'Road.'),
    ]) {
      const { service, logInPgTx } = makeService([
        [{ ...REPORTED, status: 'In Progress', active_work_orders: 2 }],
        [],
      ]);
      await expect(act(service)).rejects.toThrow(
        new ConflictException(
          'Ticket #16 has an active Work Order. Finish or cancel its Work Orders before reassigning or referring it.',
        ),
      );
      expect(logInPgTx).not.toHaveBeenCalled();
    }
  });

  it("refuses another office's ticket (403) and a System Administrator (403)", async () => {
    const other = makeService([
      [{ ...REPORTED, assigned_office: 'MDRRMO' }],
      [],
    ]);
    await expect(
      other.service.logReferral(
        17,
        MEO_OFFICER as AdminSession,
        'MENRO',
        'Tree.',
      ),
    ).rejects.toThrow(
      new ForbiddenException("You do not have access to this office's data."),
    );

    const mis = makeService([[REPORTED]]);
    await expect(
      mis.service.reassignOffice(
        17,
        SYSTEM_ADMIN as AdminSession,
        'MDRRMO',
        'Flood.',
      ),
    ).rejects.toThrow(
      new ForbiddenException(
        'Only MEO, MDRRMO and Focal Personnel can reassign or refer a ticket.',
      ),
    );
  });

  it('refuses a Reassign to the office that already holds the ticket (400)', async () => {
    const { service, logInPgTx } = makeService([[REPORTED]]);
    await expect(
      service.reassignOffice(
        18,
        MEO_OFFICER as AdminSession,
        'MEO',
        'No change.',
      ),
    ).rejects.toThrow(
      new BadRequestException('Ticket #18 is already assigned to MEO.'),
    );
    expect(logInPgTx).not.toHaveBeenCalled();
  });

  it.each([
    ['no reason', undefined],
    ['a blank reason', '  \n '],
    ['a non-text reason', 42],
  ])(
    'refuses a Reassign or Refer with %s (400) before reading the ticket',
    async (_label, reason) => {
      for (const act of [
        (s: TicketsService) =>
          s.reassignOffice(19, MEO_OFFICER as AdminSession, 'MDRRMO', reason),
        (s: TicketsService) =>
          s.logReferral(19, MEO_OFFICER as AdminSession, 'DPWH', reason),
      ]) {
        const { service, logInPgTx } = makeService([]);
        await expect(act(service)).rejects.toThrow(
          new BadRequestException('A reason is required.'),
        );
        expect(logInPgTx).not.toHaveBeenCalled();
      }
    },
  );

  it('refuses a reason over 1000 characters (400)', async () => {
    const { service } = makeService([]);
    await expect(
      service.reassignOffice(
        19,
        MEO_OFFICER as AdminSession,
        'MDRRMO',
        'x'.repeat(1001),
      ),
    ).rejects.toThrow(
      new BadRequestException('The reason must be 1000 characters or fewer.'),
    );
  });

  it('logs ticket_referral_noted with the trimmed agency and reason, without mutating the ticket row', async () => {
    const { service, logInPgTx } = makeService([
      [REPORTED], // locked ticket
      [], // latest routing action: none
      [{}], // INSERT routing_actions
    ]);

    await service.logReferral(
      9,
      MEO_OFFICER as AdminSession,
      ' Water utility provider ',
      ' Contacted 8/15 ',
    );

    expect(logInPgTx).toHaveBeenCalledTimes(1);
    const [, input] = logInPgTx.mock.calls[0] as [
      unknown,
      { actionType: string; targetId: number; metadata: unknown },
    ];
    expect(input.actionType).toBe('ticket_referral_noted');
    expect(input.targetId).toBe(9);
    expect(input.metadata).toEqual({
      agency: 'Water utility provider',
      reason: 'Contacted 8/15',
    });
  });

  it('refuses a Refer to the agency the latest routing action already referred it to (400)', async () => {
    const { service, logInPgTx } = makeService([
      [REPORTED],
      [{ action_type: 'REFER', referral_target: 'DPWH' }],
    ]);
    await expect(
      service.logReferral(20, MEO_OFFICER as AdminSession, 'dpwh', 'Again.'),
    ).rejects.toThrow(
      new BadRequestException('Ticket #20 is already referred to DPWH.'),
    );
    expect(logInPgTx).not.toHaveBeenCalled();
  });

  it('allows the same agency again once a Reassign came after that referral, and a different agency any time', async () => {
    const afterReassign = makeService([
      [REPORTED],
      [{ action_type: 'REASSIGN', referral_target: null }],
      [{}],
    ]);
    await expect(
      afterReassign.service.logReferral(
        21,
        MEO_OFFICER as AdminSession,
        'DPWH',
        'Back to DPWH.',
      ),
    ).resolves.toBeUndefined();

    const otherAgency = makeService([
      [REPORTED],
      [{ action_type: 'REFER', referral_target: 'DPWH' }],
      [{}],
    ]);
    await expect(
      otherAgency.service.logReferral(
        21,
        MEO_OFFICER as AdminSession,
        'MENRO',
        'Environmental.',
      ),
    ).resolves.toBeUndefined();
  });

  it.each([
    ['an empty agency', '   ', 'Agency is required'],
    [
      'an agency over 200 characters',
      'x'.repeat(201),
      'Agency must be at most 200 characters',
    ],
    [
      'a municipal office as the agency',
      ' mdrrmo ',
      'mdrrmo is a municipal office, not an external agency. Use Reassign to move the ticket between MEO and MDRRMO.',
    ],
  ])('refuses %s (400)', async (_label, agency, message) => {
    const { service, logInPgTx } = makeService([]);
    await expect(
      service.logReferral(9, MEO_OFFICER as AdminSession, agency, 'Reason.'),
    ).rejects.toThrow(new BadRequestException(message));
    expect(logInPgTx).not.toHaveBeenCalled();
  });

  it('rejects a Reported ticket: status Rejected, status_history + ticket_rejected audit + citizen notification + email, all with the reason', async () => {
    const { service, logInPgTx, createInTx, sendReportRejected } = makeService([
      [
        {
          status: 'Reported',
          assigned_office: 'MEO',
          category: 'Pothole / Road Surface Damage',
        },
      ], // ticket lookup
      [{}], // UPDATE tickets
      [{}], // INSERT status_history
      [{ citizen_id: 1, report_id: 10, email: 'citizen@example.com' }], // citizenRows
    ]);

    const result = await service.rejectTicket(
      9,
      MEO_OFFICER as AdminSession,
      'Not within city limits.',
    );

    expect(result).toEqual({ status: 'Rejected' });

    expect(logInPgTx).toHaveBeenCalledTimes(1);
    const [, auditInput] = logInPgTx.mock.calls[0];
    expect(auditInput.actionType).toBe('ticket_rejected');
    expect(auditInput.targetType).toBe('ticket');
    expect(auditInput.targetId).toBe(9);
    expect(auditInput.metadata).toEqual({
      from: 'Reported',
      to: 'Rejected',
      reason: 'Not within city limits.',
    });

    expect(createInTx).toHaveBeenCalledTimes(1);
    const [, notificationInput] = createInTx.mock.calls[0];
    expect(notificationInput.recipientType).toBe('citizen');
    expect(notificationInput.recipientId).toBe(1);
    expect(notificationInput.type).toBe('ticket_rejected');
    expect(notificationInput.message).toContain('Not within city limits.');

    expect(sendReportRejected).toHaveBeenCalledTimes(1);
    expect(sendReportRejected).toHaveBeenCalledWith(
      'citizen@example.com',
      expect.stringContaining('/dashboard/reports/10'),
      'Not within city limits.',
    );
  });

  it.each(['Under Review', 'In Progress'])(
    'allows rejecting a %s ticket (any active status, not just Reported)',
    async (status) => {
      const { service } = makeService([
        [
          {
            status,
            assigned_office: 'MEO',
            category: 'Pothole / Road Surface Damage',
          },
        ],
        [{}],
        [{}],
        [],
      ]);
      const result = await service.rejectTicket(
        9,
        MEO_OFFICER as AdminSession,
        'No longer applicable.',
      );
      expect(result).toEqual({ status: 'Rejected' });
    },
  );

  it('rejects rejecting a ticket on another office', async () => {
    const { service } = makeService([
      [
        {
          status: 'Reported',
          assigned_office: 'MDRRMO',
          category: 'Localized Flooding',
        },
      ],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects rejecting an already-Resolved ticket', async () => {
    const { service } = makeService([
      [
        {
          status: 'Resolved',
          assigned_office: 'MEO',
          category: 'Pothole / Road Surface Damage',
        },
      ],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects rejecting an already-Rejected ticket (no double-reject)', async () => {
    const { service } = makeService([
      [
        {
          status: 'Rejected',
          assigned_office: 'MEO',
          category: 'Pothole / Road Surface Damage',
        },
      ],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).rejects.toThrow(ConflictException);
  });

  it('refuses rejection when active Work Orders remain, without writing history or audit', async () => {
    const { service, logInPgTx } = makeService([
      [{
        status: 'In Progress', assigned_office: 'MEO', category: 'Flooding',
        active_work_orders: 2,
      }],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).rejects.toThrow(
      'Ticket #9 has 2 active Work Orders. Complete or cancel them before rejecting the ticket.',
    );
    expect(logInPgTx).not.toHaveBeenCalled();
  });

  it('allows rejection when all Work Orders are completed or cancelled', async () => {
    const { service } = makeService([
      [{
        status: 'Under Review', assigned_office: 'MEO', category: 'Flooding',
        active_work_orders: 0,
      }],
      Object.assign([], { count: 1 }),
      [{}],
      [],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).resolves.toEqual({ status: 'Rejected' });
  });

  it('turns a zero-row rejection update into 409 before history or audit writes', async () => {
    const { service, logInPgTx } = makeService([
      [{
        status: 'Reported', assigned_office: 'MEO', category: 'Flooding',
        active_work_orders: 0,
      }],
      Object.assign([], { count: 0 }),
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'Reason'),
    ).rejects.toThrow(ConflictException);
    expect(logInPgTx).not.toHaveBeenCalled();
  });

  it('rejects an empty reason', async () => {
    const { service } = makeService([
      [
        {
          status: 'Reported',
          assigned_office: 'MEO',
          category: 'Pothole / Road Surface Damage',
        },
      ],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, '   '),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a reason over TICKET_REJECTION_REASON_MAX_LENGTH', async () => {
    const { service } = makeService([
      [
        {
          status: 'Reported',
          assigned_office: 'MEO',
          category: 'Pothole / Road Surface Damage',
        },
      ],
    ]);
    await expect(
      service.rejectTicket(9, MEO_OFFICER as AdminSession, 'x'.repeat(1001)),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('TicketsService.getTicketsForExport', () => {
  function makeService(rows: unknown[]) {
    const sql = ((..._args: unknown[]) => {
      return {
        then(resolve: (v: unknown) => void) {
          void Promise.resolve(rows).then(resolve);
        },
      };
    }) as unknown as Sql;
    return new TicketsService(
      sql,
      {} as MediaService,
      {} as NotificationsService,
      {} as EmailService,
      {} as ConfigService<Env, true>,
      {} as AdminAuditService,
      {} as OperationalPriorityService,
    );
  }

  it('returns the export-shaped rows the query produces', async () => {
    const service = makeService([
      {
        id: 1,
        status: 'Reported',
        assigned_office: 'MEO',
        category: 'Pothole',
        barangay_name: 'Poblacion',
        member_count: 2,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ]);
    const rows = await service.getTicketsForExport({ office: 'MEO' });
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(1);
    expect(rows[0]).not.toHaveProperty('title');
  });

  it('returns an empty array when nothing matches, rather than throwing', async () => {
    const service = makeService([]);
    await expect(
      service.getTicketsForExport({ office: 'MDRRMO' }),
    ).resolves.toEqual([]);
  });

  it('defaults to no filters when called with no arguments', async () => {
    const service = makeService([]);
    await expect(service.getTicketsForExport()).resolves.toEqual([]);
  });
});

// No DB test harness (see reports.service.spec.ts's comment on this pattern)
// — the disputed filter's office-scoping is enforced by the same
// `filters.office` clause every other filter already goes through, so the
// regression to guard against is a hand-rolled disputed WHERE clause that
// bypasses it, not a logic bug in the clause itself.
describe('getTicketsForAdmin disputed filter wiring', () => {
  const ticketsServiceSource = readFileSync(
    join(__dirname, 'tickets.service.ts'),
    'utf8',
  );

  it('selects disputed_at and narrows on it only when the filter is set', () => {
    expect(ticketsServiceSource).toMatch(
      /SELECT t\.id, t\.category,[\s\S]*?t\.disputed_at,/,
    );
    expect(ticketsServiceSource).toMatch(
      /AND \(\$\{filters\.disputed \? true : null\}::boolean IS NULL OR t\.disputed_at IS NOT NULL\)/,
    );
  });

  it('places the disputed filter alongside (not before) the office-scoping WHERE clause', () => {
    const selectIdx = ticketsServiceSource.indexOf('SELECT t.id, t.category,');
    const officeClauseIdx = ticketsServiceSource.indexOf(
      't.assigned_office = ${filters.office ?? null}::office)',
      selectIdx,
    );
    const disputedClauseIdx = ticketsServiceSource.indexOf(
      't.disputed_at IS NOT NULL)',
      selectIdx,
    );
    expect(officeClauseIdx).toBeGreaterThan(-1);
    expect(disputedClauseIdx).toBeGreaterThan(officeClauseIdx);
  });

  it('getTicketDetail exposes disputed_at and dispute_reason for the admin Ticket Detail page', () => {
    const detailStart = ticketsServiceSource.indexOf('async getTicketDetail(');
    const detailSelect = ticketsServiceSource.slice(
      detailStart,
      ticketsServiceSource.indexOf('FROM tickets t', detailStart),
    );
    expect(detailSelect).toContain('t.disputed_at');
    expect(detailSelect).toContain('t.dispute_reason');
  });
});

// Same no-DB source-scan approach as the disputed wiring above. The guard is
// that the categoryReview filter rides the same office-scoped WHERE in both
// the queue list and the CSV export (which reuses parseTicketQuery), and that
// the flag is returned to the queue row and Ticket Detail.
describe('categoryReview filter wiring', () => {
  const ticketsServiceSource = readFileSync(
    join(__dirname, 'tickets.service.ts'),
    'utf8',
  );
  const CLAUSE =
    'AND (${filters.categoryReview ? true : null}::boolean IS NULL OR t.category_review_required)';

  function methodBody(name: string, endMarker: string): string {
    const start = ticketsServiceSource.indexOf(`async ${name}(`);
    expect(start).toBeGreaterThan(-1);
    return ticketsServiceSource.slice(
      start,
      ticketsServiceSource.indexOf(endMarker, start),
    );
  }

  it('getTicketsForAdmin selects category_review_required and narrows on it after the office clause', () => {
    const body = methodBody('getTicketsForAdmin', 'ORDER BY ${orderBy}');
    expect(body).toContain('t.category_review_required,');
    const officeIdx = body.indexOf(
      't.assigned_office = ${filters.office ?? null}::office)',
    );
    expect(officeIdx).toBeGreaterThan(-1);
    expect(body.indexOf(CLAUSE)).toBeGreaterThan(officeIdx);
  });

  it('getTicketsForExport applies the same clause after the office clause', () => {
    const body = methodBody('getTicketsForExport', 'LIMIT 5000');
    const officeIdx = body.indexOf(
      't.assigned_office = ${filters.office ?? null}::office)',
    );
    expect(officeIdx).toBeGreaterThan(-1);
    expect(body.indexOf(CLAUSE)).toBeGreaterThan(officeIdx);
  });

  it('getTicketDetail exposes category_review_required', () => {
    const detailStart = ticketsServiceSource.indexOf('async getTicketDetail(');
    const detailSelect = ticketsServiceSource.slice(
      detailStart,
      ticketsServiceSource.indexOf('FROM tickets t', detailStart),
    );
    expect(detailSelect).toContain('t.category_review_required');
  });
});

describe('ticket-status notification email selection', () => {
  const ticketsServiceSource = readFileSync(
    join(__dirname, 'tickets.service.ts'),
    'utf8',
  );

  it('keeps advanceStatus email delivery post-commit and limited to resolved tickets', () => {
    // Phase 5, step 5c: the fan-out moved into notifyCitizensOfStatus and
    // the send into sendResolvedEmails, which resolveTicket calls after its
    // transaction commits.
    expect(ticketsServiceSource).toMatch(
      /return status === 'Resolved'\s*\n\s*\? citizenRows/,
    );
    expect(ticketsServiceSource).toMatch(
      /emailRecipients = await this\.pg\.begin[\s\S]*?await this\.sendResolvedEmails\(\s*emailRecipients,/,
    );
    expect(ticketsServiceSource).toMatch(
      /private async sendResolvedEmails[\s\S]*?this\.email\.sendReportResolved/,
    );
  });

  it('sends the rejection email from rejectTicket, not advanceStatus', () => {
    const advanceStatusBody = ticketsServiceSource.slice(
      ticketsServiceSource.indexOf('async advanceStatus('),
      ticketsServiceSource.indexOf('async reassignOffice('),
    );
    expect(advanceStatusBody).not.toMatch(/sendReportRejected/);
    expect(ticketsServiceSource).toMatch(/this\.email\.sendReportRejected/);
  });

  it('does not add email delivery to routine in-app-only status updates', () => {
    expect(ticketsServiceSource).not.toMatch(/sendReportReceived/);
    expect(ticketsServiceSource).not.toMatch(/sendTicketUnderReview/);
    expect(ticketsServiceSource).not.toMatch(/sendTicketInProgress/);
  });
});

// Manuscript revision Phase 2, step 2b (Appendix H): resolving records the
// outcome in the same UPDATE (chosen by staff since Phase 5, step 5c; until
// then always MUNICIPAL_ACTION_COMPLETED); the other transitions and
// rejecting leave it untouched (NULL).
// Same fake client as the audit-logging block above, except that it also
// records each query's text and values.
describe('resolution_outcome on status changes (Phase 2, step 2b)', () => {
  function makeRecordingService(rows: unknown[][]) {
    const calls: { text: string; values: unknown[] }[] = [];
    let i = 0;
    const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ text: strings.join('?'), values });
      return {
        then(resolve: (v: unknown) => void) {
          void Promise.resolve(rows[i++] ?? []).then(resolve);
        },
      };
    }) as unknown as Sql;
    (
      sql as unknown as {
        begin: (cb: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
      }
    ).begin = (cb) => cb(sql);
    Object.assign(sql, {
      savepoint: (cb: (sp: Sql) => Promise<unknown>) => cb(sql),
    });
    const service = new TicketsService(
      sql,
      {} as MediaService,
      { createInTx: jest.fn() } as unknown as NotificationsService,
      {
        sendReportResolved: jest.fn(),
        sendReportRejected: jest.fn(),
      } as unknown as EmailService,
      {
        get: jest.fn().mockReturnValue('https://porac.example'),
      } as unknown as ConfigService<Env, true>,
      {
        logInPgTx: jest.fn().mockResolvedValue(undefined),
      } as unknown as AdminAuditService,
      {} as OperationalPriorityService,
    );
    const ticketUpdate = () => {
      const update = calls.find((c) => c.text.includes('UPDATE tickets'));
      if (!update) throw new Error('no UPDATE tickets query was issued');
      return update;
    };
    return { service, ticketUpdate };
  }

  // Phase 5, step 5c: the outcome is chosen (no longer always
  // MUNICIPAL_ACTION_COMPLETED) and written as-is, with the notes, in the
  // same UPDATE — no COALESCE carry-over from an earlier resolution. The
  // full resolve and return rules are in ticket-resolution.spec.ts.
  it('writes the chosen outcome and the notes in the same UPDATE that resolves the ticket, without COALESCE', async () => {
    const facts = {
      status: 'In Progress',
      assigned_office: 'MEO',
      merged_into_ticket_id: null,
      active_work_orders: 0,
      referral_count: 1,
    };
    const { service, ticketUpdate } = makeRecordingService([
      [
        {
          status: 'In Progress',
          assigned_office: 'MEO',
          category: 'Streetlight Out',
          merged_into_ticket_id: null,
        },
      ], // ticket lookup
      [facts], // resolve facts, before any photo upload
      [], // SET LOCAL statement_timeout
      [facts], // resolve facts, locked
      [{}], // UPDATE tickets
      [{}], // INSERT status_history
      [], // citizenRows (no notification recipients)
    ]);

    const result = await service.advanceStatus(
      7,
      MEO_OFFICER as AdminSession,
      '  Referred to the electric cooperative.  ',
      undefined,
      'EXTERNAL_REFERRAL',
    );

    expect(result).toEqual({ status: 'Resolved' });
    const update = ticketUpdate();
    expect(update.text).not.toMatch(/COALESCE/);
    expect(update.text).toMatch(/resolution_outcome = \?::resolution_outcome/);
    expect(update.values).toContain('EXTERNAL_REFERRAL');
    expect(update.values).toContain('Referred to the electric cooperative.');
    expect(update.values).not.toContain('MUNICIPAL_ACTION_COMPLETED');
  });

  it.each([
    ['Reported', 'Under Review'],
    ['Under Review', 'In Progress'],
  ])(
    'leaves resolution_outcome as it was when advancing %s to %s',
    async (from, to) => {
      const { service, ticketUpdate } = makeRecordingService([
        [{ status: from, assigned_office: 'MEO', category: 'Streetlight Out' }],
        [{}],
        [{}],
        [],
      ]);

      await service.advanceStatus(
        7,
        MEO_OFFICER as AdminSession,
        undefined,
        undefined,
      );

      const update = ticketUpdate();
      expect(update.values).toContain(to);
      expect(update.values).not.toContain('MUNICIPAL_ACTION_COMPLETED');
    },
  );

  it('rejecting a ticket never writes resolution_outcome, so it stays NULL', async () => {
    const { service, ticketUpdate } = makeRecordingService([
      [
        {
          status: 'Reported',
          assigned_office: 'MEO',
          category: 'Streetlight Out',
        },
      ],
      [{}],
      [{}],
      [],
    ]);

    await service.rejectTicket(
      9,
      MEO_OFFICER as AdminSession,
      'Duplicate of an earlier report.',
    );

    const update = ticketUpdate();
    expect(update.text).toContain("status = 'Rejected'");
    expect(update.text).not.toContain('resolution_outcome');
  });

  it('getTicketDetail selects initial_assigned_office and resolution_outcome, and each report its tracking_reference', () => {
    const source = readFileSync(join(__dirname, 'tickets.service.ts'), 'utf8');
    const detailStart = source.indexOf('async getTicketDetail(');
    const detailSelect = source.slice(
      detailStart,
      source.indexOf('FROM tickets t', detailStart),
    );
    expect(detailSelect).toContain('t.initial_assigned_office');
    expect(detailSelect).toContain('t.resolution_outcome');
    const reportsStart = source.indexOf(
      'const reports = await sql<TicketReport[]>',
      detailStart,
    );
    const reportsSelect = source.slice(
      reportsStart,
      source.indexOf('FROM reports WHERE ticket_id', reportsStart),
    );
    expect(reportsSelect).toContain('tracking_reference');
  });
});

// Manuscript revision Phase 2, step 2c (Appendix H ROUTING_ACTIONS): every
// office_reassignments insert and every ticket_referral_noted audit event is
// joined by one routing_actions row in the same transaction. Same fake client
// as the blocks above; it also records each query's text, values, and
// whether it ran inside the sql.begin callback. An Error in `rows` makes
// that query reject.
describe('routing_actions dual-write (Phase 2, step 2c; reasons required since Phase 5, step 5a)', () => {
  const MEO_ADMIN = {
    adminId: 4,
    adminName: 'Maria Santos',
    email: 'maria@porac.gov.ph',
    accountType: 'PERSONNEL',
    isFocal: false,
    office: 'MEO',
  } as AdminSession;
  const FOCAL_ADMIN = {
    adminId: 9,
    adminName: 'Diana Torres',
    email: 'focal@porac.gov.ph',
    accountType: 'PERSONNEL',
    isFocal: true,
    office: 'MDRRMO',
  } as AdminSession;

  function makeRecordingService(rows: unknown[]) {
    const calls: { text: string; values: unknown[]; inTx: boolean }[] = [];
    let i = 0;
    let inTx = false;
    const sql = ((strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ text: strings.join('?'), values, inTx });
      const row = rows[i++] ?? [];
      return {
        then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
          if (row instanceof Error) reject(row);
          else void Promise.resolve(row).then(resolve);
        },
      };
    }) as unknown as Sql;
    (
      sql as unknown as {
        begin: (cb: (tx: Sql) => Promise<unknown>) => Promise<unknown>;
      }
    ).begin = async (cb) => {
      inTx = true;
      try {
        return await cb(sql);
      } finally {
        inTx = false;
      }
    };
    const logInPgTx = jest.fn().mockResolvedValue(undefined);
    const service = new TicketsService(
      sql,
      {} as MediaService,
      { createInTx: jest.fn() } as unknown as NotificationsService,
      {} as EmailService,
      {} as ConfigService<Env, true>,
      { logInPgTx } as unknown as AdminAuditService,
      {} as OperationalPriorityService,
    );
    const routingInserts = () =>
      calls.filter((c) => c.text.includes('INSERT INTO routing_actions'));
    return { service, calls, routingInserts };
  }

  const LOCKED = {
    assigned_office: 'MEO',
    category: 'Pothole',
    status: 'In Progress',
    merged_into_ticket_id: null,
    active_work_orders: 0,
  };

  it('reassignOffice locks the ticket, then writes exactly one REASSIGN row with the reason, in the same transaction as office_reassignments', async () => {
    const { service, calls, routingInserts } = makeRecordingService([
      [LOCKED], // locked ticket
      [{}], // UPDATE tickets
      [{}], // INSERT office_reassignments
      [{}], // INSERT routing_actions
    ]);

    await service.reassignOffice(
      21,
      MEO_ADMIN,
      'MDRRMO',
      '  Flooding is MDRRMO  ',
    );

    // The rule is checked on the row locked inside the transaction, with
    // its active Work Order count read in the same statement.
    expect(calls[0].inTx).toBe(true);
    expect(calls[0].text).toContain('FOR UPDATE OF t');
    expect(calls[0].text).toContain("w.status IN ('pending', 'in_progress')");
    const inserts = routingInserts();
    expect(inserts).toHaveLength(1);
    expect(inserts[0].inTx).toBe(true);
    expect(inserts[0].text).toContain("'REASSIGN'");
    expect(inserts[0].text).toMatch(/now\(\)\s*\)\s*$/);
    expect(inserts[0].values).toEqual([
      21,
      'MEO',
      'MDRRMO',
      'Flooding is MDRRMO',
      4,
      'Maria Santos',
      ROUTING_ADMIN_NAME_MAX_LENGTH,
    ]);
    const reassignment = calls.find((c) =>
      c.text.includes('INSERT INTO office_reassignments'),
    );
    expect(reassignment?.inTx).toBe(true);
    expect(reassignment?.values).toEqual([
      21,
      'MEO',
      'MDRRMO',
      4,
      'Maria Santos',
    ]);
  });

  it("Focal's Reassign (same reassignOffice path) writes one REASSIGN row with Focal as the actor", async () => {
    const { service, routingInserts } = makeRecordingService([
      [{ ...LOCKED, status: 'Reported' }], // locked ticket
      [{}], // UPDATE tickets
      [{}], // INSERT office_reassignments
      [{}], // INSERT routing_actions
    ]);

    await service.reassignOffice(22, FOCAL_ADMIN, 'MDRRMO', 'Flood report.');

    const inserts = routingInserts();
    expect(inserts).toHaveLength(1);
    expect(inserts[0].inTx).toBe(true);
    expect(inserts[0].values).toEqual([
      22,
      'MEO',
      'MDRRMO',
      'Flood report.',
      9,
      'Diana Torres',
      ROUTING_ADMIN_NAME_MAX_LENGTH,
    ]);
  });

  it('a refused reassign writes no routing row and no office_reassignments row', async () => {
    const { service, calls, routingInserts } = makeRecordingService([
      [{ ...LOCKED, assigned_office: 'MDRRMO', status: 'Reported' }],
    ]);

    await expect(
      service.reassignOffice(23, MEO_ADMIN, 'MDRRMO', 'Reason.'),
    ).rejects.toThrow(ForbiddenException);
    expect(routingInserts()).toHaveLength(0);
    expect(
      calls.some((c) => c.text.includes('INSERT INTO office_reassignments')),
    ).toBe(false);
  });

  it('a reassign whose office_reassignments insert fails writes no routing row (the transaction rolls back)', async () => {
    const { service, routingInserts } = makeRecordingService([
      [LOCKED],
      [{}], // UPDATE tickets
      new Error('insert failed'), // INSERT office_reassignments
    ]);

    await expect(
      service.reassignOffice(24, MEO_ADMIN, 'MDRRMO', 'Reason.'),
    ).rejects.toThrow('insert failed');
    expect(routingInserts()).toHaveLength(0);
  });

  it('logReferral writes exactly one REFER row in its transaction, with the trimmed reason', async () => {
    const { service, calls, routingInserts } = makeRecordingService([
      [{ ...LOCKED, category: 'Leaking Pipe' }], // locked ticket
      [], // latest routing action: none
      [{}], // INSERT routing_actions
    ]);

    await service.logReferral(
      31,
      MEO_ADMIN,
      ' Water district ',
      '  Called the hotline  ',
    );

    expect(calls[0].text).toContain('FOR UPDATE OF t');
    expect(calls[1].text).toContain('FROM routing_actions');
    expect(calls[1].inTx).toBe(true);
    const inserts = routingInserts();
    expect(inserts).toHaveLength(1);
    expect(inserts[0].inTx).toBe(true);
    expect(inserts[0].text).toMatch(/'REFER', \?, NULL, \?/);
    expect(inserts[0].values).toEqual([
      31,
      'MEO', // from_office: the ticket's current office
      'Water district', // referral_target: the agency as stored in the audit metadata
      'Called the hotline',
      4,
      'Maria Santos',
      ROUTING_ADMIN_NAME_MAX_LENGTH,
    ]);
  });

  it('a refused referral (no-op destination) writes no routing row', async () => {
    const { service, routingInserts } = makeRecordingService([
      [LOCKED],
      [{ action_type: 'REFER', referral_target: 'MENRO' }],
    ]);

    await expect(
      service.logReferral(32, MEO_ADMIN, 'MENRO', 'Again.'),
    ).rejects.toThrow(BadRequestException);
    expect(routingInserts()).toHaveLength(0);
  });

  it('caps the admin name at the varchar(100) limit in SQL, for both inserts', async () => {
    const { service, routingInserts } = makeRecordingService([
      [LOCKED],
      [{}],
      [{}],
      [{}],
      [{ ...LOCKED, assigned_office: 'MDRRMO', category: 'Leaking Pipe' }],
      [],
      [{}],
    ]);

    await service.reassignOffice(34, MEO_ADMIN, 'MDRRMO', 'Reason.');
    await service.logReferral(
      34,
      { ...MEO_ADMIN, office: 'MDRRMO' },
      'MENRO',
      'Reason.',
    );

    const inserts = routingInserts();
    expect(inserts).toHaveLength(2);
    for (const insert of inserts) {
      expect(insert.text).toContain('left(?::text, ?::int)');
      expect(insert.values.at(-1)).toBe(ROUTING_ADMIN_NAME_MAX_LENGTH);
    }
  });

  it('no new routing row is written with the not-recorded text any more', () => {
    const source = readFileSync(join(__dirname, 'tickets.service.ts'), 'utf8');
    const writes = source.slice(source.indexOf('async reassignOffice('));
    expect(writes).not.toContain('ROUTING_REASON_NOT_RECORDED');
  });

  it('migration 0037 backfills with the same not-recorded text as the app', () => {
    const migration = readFileSync(
      join(__dirname, '..', '..', 'drizzle', '0037_routing_actions.sql'),
      'utf8',
    );
    // The REASSIGN and REFER backfills.
    expect(migration.split(`'${ROUTING_REASON_NOT_RECORDED}'`).length - 1).toBe(
      2,
    );
  });
});
