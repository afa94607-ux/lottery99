import {
  ActiveDrawState,
  AppUser,
  AuditLogEntry,
  BalanceTransaction,
  BetTicket,
  ChannelLetter,
  D1Database,
  D1PreparedStatement,
  DailyFinancialReport,
  DetailedBetReportRow,
  FinancialReportsSummary,
  PersistedRoundMeta,
  PlayerFinancialReport,
  RoundFinancialReport,
  RoundResult,
  SystemConfig,
  TransactionType,
} from './types';
import {
  formatCambodiaDateYmd,
  formatDateTimeNow,
  generateSessionToken,
  generateUniqueCode,
  getCryptoRandomLotteryNumber,
  hashPassword,
  verifyPassword,
} from './security';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  payoutRate: 91,
  drawIntervalSeconds: 300,
  minBetAmount: 100,
  maxBetAmount: 5000000,
  isSystemOpen: true,
  autoDrawEnabled: true,
};

const INITIAL_PAST_ROUNDS: RoundResult[] = [
  {
    roundId: '26292#148',
    drawTime: '12:58',
    date: '19-10-2026',
    numbers: { A: '48', B: '92', C: '83', D: '17', E: '28' },
    timestamp: Date.now() - 30000,
  },
  {
    roundId: '26292#147',
    drawTime: '12:58',
    date: '19-10-2026',
    numbers: { A: '89', B: '85', C: '94', D: '80', E: '97' },
    timestamp: Date.now() - 90000,
  },
  {
    roundId: '26292#146',
    drawTime: '12:58',
    date: '19-10-2026',
    numbers: { A: '20', B: '75', C: '07', D: '20', E: '57' },
    timestamp: Date.now() - 150000,
  },
  {
    roundId: '26292#145',
    drawTime: '12:57',
    date: '19-10-2026',
    numbers: { A: '10', B: '44', C: '33', D: '82', E: '61' },
    timestamp: Date.now() - 210000,
  },
  {
    roundId: '26292#144',
    drawTime: '12:52',
    date: '19-10-2026',
    numbers: { A: '42', B: '38', C: '82', D: '31', E: '49' },
    timestamp: Date.now() - 510000,
  },
  {
    roundId: '26292#143',
    drawTime: '12:47',
    date: '19-10-2026',
    numbers: { A: '10', B: '21', C: '17', D: '01', E: '58' },
    timestamp: Date.now() - 810000,
  },
  {
    roundId: '26292#142',
    drawTime: '12:42',
    date: '19-10-2026',
    numbers: { A: '02', B: '61', C: '34', D: '85', E: '47' },
    timestamp: Date.now() - 1110000,
  },
];

type DbRow = Record<string, unknown>;

export class LotteryD1Database {
  constructor(private readonly db: D1Database) {}

  private parseRole(raw: unknown): AppUser['role'] {
    const val = String(raw || 'PLAYER');
    if (val === 'OWNER' || val === 'MASTER_1' || val === 'MASTER_2') return val;
    return 'PLAYER';
  }

  private mapAccountRow(row: DbRow): AppUser {
    return {
      id: String(row.id),
      username: String(row.username),
      name: String(row.name),
      nickname: row.nickname ? String(row.nickname) : undefined,
      role: this.parseRole(row.role),
      balance: Number(row.balance) || 0,
      creditLimit: Number(row.credit_limit) || 0,
      phone: row.phone ? String(row.phone) : undefined,
      status: String(row.status) === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
      commissionRate: Number(row.commission_rate) || 0,
      parentId: row.parent_id ? String(row.parent_id) : null,
      parentUsername: row.parent_username ? String(row.parent_username) : null,
      createdBy: row.created_by ? String(row.created_by) : null,
      createdByUsername: row.created_by_username ? String(row.created_by_username) : null,
      canCreateSubMasters: row.can_create_sub_masters === undefined ? true : Number(row.can_create_sub_masters) !== 0,
      usernamePrefix: row.username_prefix ? String(row.username_prefix) : null,
      createdAt: String(row.created_at),
      notes: row.notes ? String(row.notes) : undefined,
    };
  }

  private mapTicketRow(row: DbRow): BetTicket {
    const timestamp = Number(row.timestamp) || 0;
    const settledAt =
      row.settled_at !== null && row.settled_at !== undefined ? Number(row.settled_at) : null;
    const dateSourceMs = settledAt && settledAt > 0 ? settledAt : timestamp || Date.now();

    return {
      ticketId: String(row.ticket_id),
      userId: String(row.user_id),
      username: row.username ? String(row.username) : undefined,
      roundId: String(row.round_id),
      createdAt: String(row.created_at),
      dateYmd: formatCambodiaDateYmd(dateSourceMs),
      timestamp,
      settledAt,
      channels: JSON.parse(String(row.channels_json || '[]')),
      numbers: JSON.parse(String(row.numbers_json || '[]')),
      stakePerUnit: Number(row.stake_per_unit) || 0,
      totalBetsCount: Number(row.total_bets_count) || 0,
      totalCost: Number(row.total_cost) || 0,
      status: String(row.status) as BetTicket['status'],
      wonAmount: Number(row.won_amount) || 0,
      winningHits: JSON.parse(String(row.winning_hits_json || '[]')),
    };
  }

  private mapTransactionRow(row: DbRow): BalanceTransaction {
    return {
      transactionId: String(row.transaction_id),
      userId: String(row.user_id),
      userName: String(row.user_name),
      userRole: this.parseRole(row.user_role),
      type: String(row.type) as TransactionType,
      amount: Number(row.amount) || 0,
      previousBalance: Number(row.previous_balance) || 0,
      newBalance: Number(row.new_balance) || 0,
      paymentMethod: String(row.payment_method),
      note: row.note ? String(row.note) : undefined,
      adminId: String(row.admin_id),
      relatedUserId: row.related_user_id ? String(row.related_user_id) : undefined,
      relatedUsername: row.related_username ? String(row.related_username) : undefined,
      clientRequestId: row.client_request_id ? String(row.client_request_id) : undefined,
      timestamp: Number(row.timestamp) || 0,
      createdAt: String(row.created_at),
    };
  }

  private auditLogStmt(
    actorId: string,
    actorUsername: string,
    action: string,
    targetId: string | undefined,
    details: string,
    now = Date.now()
  ): D1PreparedStatement {
    const { dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    return this.db
      .prepare(
        `INSERT INTO audit_logs (actor_id, actor_username, action, target_id, details, timestamp, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(actorId, actorUsername, action, targetId || null, details, now, dateTimeYmdHm);
  }

  async ensureSystemConfigRow(): Promise<void> {
    const row = await this.db
      .prepare(`SELECT id FROM system_config WHERE id = 1`)
      .first<DbRow>();
    if (!row) {
      const now = Date.now();
      const duration = DEFAULT_SYSTEM_CONFIG.drawIntervalSeconds;
      await this.db
        .prepare(
          `INSERT INTO system_config (
            id, payout_rate, draw_interval_seconds, min_bet_amount, max_bet_amount,
            is_system_open, auto_draw_enabled, forced_numbers_json,
            current_round_number, round_start_time, round_end_time, is_drawing, active_draw_json
          ) VALUES (1, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 0, NULL)`
        )
        .bind(
          DEFAULT_SYSTEM_CONFIG.payoutRate,
          duration,
          DEFAULT_SYSTEM_CONFIG.minBetAmount,
          DEFAULT_SYSTEM_CONFIG.maxBetAmount,
          DEFAULT_SYSTEM_CONFIG.isSystemOpen ? 1 : 0,
          DEFAULT_SYSTEM_CONFIG.autoDrawEnabled ? 1 : 0,
          149,
          now,
          now + duration * 1000
        )
        .run();
    }
  }

  // =========================================================================
  // OWNER & AUTHENTICATION
  // =========================================================================

  async hasOwnerAccount(): Promise<boolean> {
    const row = await this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM accounts WHERE role = 'OWNER'`)
      .first<{ cnt: number }>();
    return Number(row?.cnt || 0) > 0;
  }

  async authenticateOwner(
    username: string,
    password: string
  ): Promise<{ token: string; account: AppUser } | null> {
    const clean = username.trim().toLowerCase();
    if (!clean || !password) return null;

    const row = await this.db
      .prepare(
        `SELECT * FROM accounts WHERE (username_lower = ? OR LOWER(id) = ?) AND role = 'OWNER' LIMIT 1`
      )
      .bind(clean, clean)
      .first<DbRow>();

    if (!row) return null;
    if (String(row.status) !== 'ACTIVE') return null;
    if (!verifyPassword(password, String(row.password_hash))) return null;

    const account = this.mapAccountRow(row);
    const token = generateSessionToken();
    const now = Date.now();

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO sessions (token, account_id, role, created_at, expires_at, revoked)
           VALUES (?, ?, 'OWNER', ?, ?, 0)`
        )
        .bind(token, account.id, now, now + SESSION_TTL_MS),
      this.auditLogStmt(
        account.id,
        account.username,
        'OWNER_LOGIN',
        account.id,
        'Owner signed in to Admin Panel.',
        now
      ),
    ]);

    return { token, account };
  }

  async authenticatePlayer(
    identifier: string,
    password: string
  ): Promise<
    { ok: true; token: string; account: AppUser } | { ok: false; code: 'INVALID' | 'SUSPENDED' }
  > {
    const clean = identifier.trim().toLowerCase();
    if (!clean || !password) return { ok: false, code: 'INVALID' };

    const normalizedPhone = identifier.replace(/\s+/g, '');
    const row = await this.db
      .prepare(
        `SELECT * FROM accounts
         WHERE role = 'PLAYER'
           AND (username_lower = ? OR LOWER(id) = ? OR REPLACE(COALESCE(phone, ''), ' ', '') = ?)
         LIMIT 1`
      )
      .bind(clean, clean, normalizedPhone)
      .first<DbRow>();

    if (!row) return { ok: false, code: 'INVALID' };
    if (!verifyPassword(password, String(row.password_hash))) {
      return { ok: false, code: 'INVALID' };
    }
    if (String(row.status) !== 'ACTIVE') {
      return { ok: false, code: 'SUSPENDED' };
    }

    const account = this.mapAccountRow(row);
    const token = generateSessionToken();
    const now = Date.now();

    await this.db
      .prepare(
        `INSERT INTO sessions (token, account_id, role, created_at, expires_at, revoked)
         VALUES (?, ?, 'PLAYER', ?, ?, 0)`
      )
      .bind(token, account.id, now, now + SESSION_TTL_MS)
      .run();

    return { ok: true, token, account };
  }

  async authenticateMaster(
    identifier: string,
    password: string
  ): Promise<
    { ok: true; token: string; account: AppUser } | { ok: false; code: 'INVALID' | 'SUSPENDED' }
  > {
    const clean = identifier.trim().toLowerCase();
    if (!clean || !password) return { ok: false, code: 'INVALID' };

    const row = await this.db
      .prepare(
        `SELECT a.*, p.username AS parent_username, c.username AS created_by_username
         FROM accounts a
         LEFT JOIN accounts p ON p.id = a.parent_id
         LEFT JOIN accounts c ON c.id = a.created_by
         WHERE a.role IN ('MASTER_1', 'MASTER_2')
           AND (a.username_lower = ? OR LOWER(a.id) = ?)
         LIMIT 1`
      )
      .bind(clean, clean)
      .first<DbRow>();

    if (!row) return { ok: false, code: 'INVALID' };
    if (!verifyPassword(password, String(row.password_hash))) {
      return { ok: false, code: 'INVALID' };
    }
    if (String(row.status) !== 'ACTIVE') {
      return { ok: false, code: 'SUSPENDED' };
    }

    const account = this.mapAccountRow(row);
    const token = generateSessionToken();
    const now = Date.now();

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO sessions (token, account_id, role, created_at, expires_at, revoked)
           VALUES (?, ?, ?, ?, ?, 0)`
        )
        .bind(token, account.id, account.role, now, now + SESSION_TTL_MS),
      this.auditLogStmt(
        account.id,
        account.username,
        'MASTER_LOGIN',
        account.id,
        `${account.role} (${account.username}) signed in to Master Portal.`,
        now
      ),
    ]);

    return { ok: true, token, account };
  }

  async verifySession(
    token: string,
    requiredRole?: AppUser['role'] | AppUser['role'][]
  ): Promise<AppUser | null> {
    if (!token) return null;
    const now = Date.now();
    const row = await this.db
      .prepare(
        `SELECT a.*, p.username AS parent_username, c.username AS created_by_username
         FROM sessions s
         JOIN accounts a ON a.id = s.account_id
         LEFT JOIN accounts p ON p.id = a.parent_id
         LEFT JOIN accounts c ON c.id = a.created_by
         WHERE s.token = ? AND s.revoked = 0 AND s.expires_at > ?
         LIMIT 1`
      )
      .bind(token, now)
      .first<DbRow>();

    if (!row) return null;
    const account = this.mapAccountRow(row);
    if (account.status !== 'ACTIVE') return null;
    if (requiredRole) {
      const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
      if (!allowed.includes(account.role)) return null;
    }
    return account;
  }

  async revokeSession(token: string): Promise<void> {
    if (!token) return;
    await this.db
      .prepare(`UPDATE sessions SET revoked = 1 WHERE token = ?`)
      .bind(token)
      .run();
  }

  async changeOwnerPassword(
    owner: AppUser,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    if (!newPassword || newPassword.trim().length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    const row = await this.db
      .prepare(`SELECT password_hash FROM accounts WHERE id = ? AND role = 'OWNER'`)
      .bind(owner.id)
      .first<DbRow>();

    if (!row || !verifyPassword(currentPassword, String(row.password_hash))) {
      throw new Error('Current password is incorrect.');
    }

    const newHash = hashPassword(newPassword.trim());
    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?`)
        .bind(newHash, now, owner.id),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'CHANGE_OWNER_PASSWORD',
        owner.id,
        'Owner changed their administrative password.',
        now
      ),
    ]);
  }

  // =========================================================================
  // PLAYER MANAGEMENT (OWNER ONLY)
  // =========================================================================

  async listPlayers(): Promise<AppUser[]> {
    const res = await this.db
      .prepare(
        `SELECT a.*, p.username AS parent_username, c.username AS created_by_username
         FROM accounts a
         LEFT JOIN accounts p ON p.id = a.parent_id
         LEFT JOIN accounts c ON c.id = a.created_by
         WHERE a.role = 'PLAYER'
         ORDER BY a.updated_at DESC, a.created_at DESC`
      )
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapAccountRow(r));
  }

  async listMasters(): Promise<AppUser[]> {
    const res = await this.db
      .prepare(
        `SELECT a.*, p.username AS parent_username, c.username AS created_by_username
         FROM accounts a
         LEFT JOIN accounts p ON p.id = a.parent_id
         LEFT JOIN accounts c ON c.id = a.created_by
         WHERE a.role IN ('MASTER_1', 'MASTER_2')
         ORDER BY a.role ASC, a.updated_at DESC, a.created_at DESC`
      )
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapAccountRow(r));
  }

  async getAccountById(id: string): Promise<AppUser | null> {
    const row = await this.db
      .prepare(
        `SELECT a.*, p.username AS parent_username, c.username AS created_by_username
         FROM accounts a
         LEFT JOIN accounts p ON p.id = a.parent_id
         LEFT JOIN accounts c ON c.id = a.created_by
         WHERE a.id = ? LIMIT 1`
      )
      .bind(id)
      .first<DbRow>();
    return row ? this.mapAccountRow(row) : null;
  }

  async createPlayer(
    owner: AppUser,
    input: {
      id?: string;
      username?: string;
      name: string;
      password: string;
      balance?: number;
      creditLimit?: number;
      phone?: string;
      notes?: string;
    }
  ): Promise<AppUser> {
    const cleanUsername = (input.username || input.id || '').trim();
    const cleanId = (input.id || cleanUsername || generateUniqueCode('USR_')).trim().toUpperCase();
    const cleanName = (input.name || cleanUsername || cleanId).trim();
    const cleanPassword = (input.password || '').trim();

    if (!cleanUsername || cleanUsername.length < 3) {
      throw new Error('Username must be at least 3 characters.');
    }
    if (!cleanPassword || cleanPassword.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }

    const dup = await this.db
      .prepare(`SELECT id FROM accounts WHERE id = ? OR username_lower = ? LIMIT 1`)
      .bind(cleanId, cleanUsername.toLowerCase())
      .first<{ id: string }>();
    if (dup) {
      throw new Error('Account ID or Username already exists.');
    }

    const initialBalance = Math.max(0, Math.round(Number(input.balance) || 0));
    const creditLimit = Math.max(0, Math.round(Number(input.creditLimit) || 2000000));
    const now = Date.now();
    const { dateYmd, dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const pwHash = hashPassword(cleanPassword);

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO accounts (
            id, username, username_lower, name, role, password_hash, balance, credit_limit,
            phone, status, commission_rate, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'PLAYER', ?, ?, ?, ?, 'ACTIVE', 0, ?, ?, ?)`
        )
        .bind(
          cleanId,
          cleanUsername,
          cleanUsername.toLowerCase(),
          cleanName,
          pwHash,
          initialBalance,
          creditLimit,
          input.phone?.trim() || null,
          input.notes?.trim() || null,
          dateYmd,
          now
        ),
    ];

    if (initialBalance > 0) {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id, timestamp, created_at
            ) VALUES (?, ?, ?, 'PLAYER', 'DEPOSIT', ?, 0, ?, 'Initial Deposit', 'Initial balance on account creation', ?, ?, ?)`
          )
          .bind(
            generateUniqueCode('TX-'),
            cleanId,
            cleanName,
            initialBalance,
            initialBalance,
            owner.username,
            now,
            dateTimeYmdHm
          )
      );
    }

    stmts.push(
      this.auditLogStmt(
        owner.id,
        owner.username,
        'CREATE_PLAYER',
        cleanId,
        `Created player ${cleanUsername} (${cleanName}) with initial balance ${initialBalance} KHR.`,
        now
      )
    );

    await this.db.batch(stmts);
    const created = await this.getAccountById(cleanId);
    if (!created) throw new Error('Failed to create player.');
    return created;
  }

  async resetPlayerPassword(owner: AppUser, playerId: string, newPassword: string): Promise<void> {
    const clean = newPassword.trim();
    if (!clean || clean.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }

    const target = await this.db
      .prepare(`SELECT id, username, role FROM accounts WHERE id = ? AND role IN ('PLAYER', 'MASTER_1', 'MASTER_2')`)
      .bind(playerId)
      .first<DbRow>();
    if (!target) {
      throw new Error('Account not found.');
    }

    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?`)
        .bind(hashPassword(clean), now, playerId),
      this.db.prepare(`UPDATE sessions SET revoked = 1 WHERE account_id = ?`).bind(playerId),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'RESET_PLAYER_PASSWORD',
        playerId,
        `Reset password for player ${String(target.username)} (${playerId}).`,
        now
      ),
    ]);
  }

  async togglePlayerStatus(
    owner: AppUser,
    playerId: string,
    explicitStatus?: 'ACTIVE' | 'SUSPENDED'
  ): Promise<AppUser> {
    const target = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? AND role IN ('PLAYER', 'MASTER_1', 'MASTER_2')`)
      .bind(playerId)
      .first<DbRow>();
    if (!target) {
      throw new Error('Account not found.');
    }

    const nextStatus: 'ACTIVE' | 'SUSPENDED' =
      explicitStatus || (String(target.status) === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
    const now = Date.now();

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(`UPDATE accounts SET status = ?, updated_at = ? WHERE id = ?`)
        .bind(nextStatus, now, playerId),
    ];

    if (nextStatus === 'SUSPENDED') {
      stmts.push(this.db.prepare(`UPDATE sessions SET revoked = 1 WHERE account_id = ?`).bind(playerId));
    }

    stmts.push(
      this.auditLogStmt(
        owner.id,
        owner.username,
        nextStatus === 'SUSPENDED' ? 'DISABLE_PLAYER' : 'ACTIVATE_PLAYER',
        playerId,
        `Changed status of player ${String(target.username)} (${playerId}) to ${nextStatus}.`,
        now
      )
    );

    await this.db.batch(stmts);
    const updated = await this.getAccountById(playerId);
    if (!updated) throw new Error('Player account not found.');
    return updated;
  }

  async deletePlayer(owner: AppUser, playerId: string): Promise<void> {
    const target = await this.db
      .prepare(`SELECT id, username, name FROM accounts WHERE id = ? AND role = 'PLAYER'`)
      .bind(playerId)
      .first<DbRow>();
    if (!target) {
      throw new Error('Player account not found.');
    }

    const pendingRow = await this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM bet_tickets WHERE user_id = ? AND status = 'PENDING'`)
      .bind(playerId)
      .first<{ cnt: number }>();
    if (Number(pendingRow?.cnt || 0) > 0) {
      throw new Error('Cannot delete player while they have pending bets in the current round.');
    }

    await this.db.batch([
      this.db.prepare(`UPDATE sessions SET revoked = 1 WHERE account_id = ?`).bind(playerId),
      this.db.prepare(`DELETE FROM accounts WHERE id = ? AND role = 'PLAYER'`).bind(playerId),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'DELETE_PLAYER',
        playerId,
        `Deleted player account ${String(target.username)} (${String(target.name)}).`
      ),
    ]);
  }

  // =========================================================================
  // CASHIER TRANSACTIONS (ATOMIC WALLET DEPOSIT / WITHDRAWAL / SET)
  // =========================================================================

  async processCashierTransaction(
    owner: AppUser,
    input: {
      userId: string;
      type: 'DEPOSIT' | 'WITHDRAWAL' | 'SET';
      amount: number;
      paymentMethod: string;
      paymentReference?: string;
      note?: string;
      clientRequestId?: string;
    }
  ): Promise<{ transaction: BalanceTransaction; account: AppUser; deduplicated?: boolean }> {
    const amount = Math.round(Number(input.amount));
    if (!Number.isFinite(amount) || (input.type === 'SET' ? amount < 0 : amount <= 0)) {
      throw new Error('ចំនួនទឹកប្រាក់មិនត្រឹមត្រូវ / Invalid transaction amount.');
    }

    const reqId = input.clientRequestId?.trim() || null;
    if (reqId) {
      const existingTx = await this.db
        .prepare(`SELECT * FROM transactions WHERE client_request_id = ? LIMIT 1`)
        .bind(reqId)
        .first<DbRow>();
      if (existingTx) {
        const existingAccount = await this.getAccountById(String(existingTx.user_id));
        if (existingAccount) {
          return {
            transaction: this.mapTransactionRow(existingTx),
            account: existingAccount,
            deduplicated: true,
          };
        }
      }
    }

    const targetRow = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? AND role IN ('PLAYER', 'MASTER_1', 'MASTER_2')`)
      .bind(input.userId)
      .first<DbRow>();
    if (!targetRow) {
      throw new Error('គណនីគោលដៅមិនត្រូវបានរកឃើញទេ / Selected account not found.');
    }
    if (String(targetRow.status) !== 'ACTIVE') {
      throw new Error(
        'គណនីត្រូវបានផ្អាក មិនអាចដាក់ឬដកប្រាក់បានទេ / Account is suspended; financial transactions are blocked.'
      );
    }

    const previousBalance = Number(targetRow.balance) || 0;
    let newBalance = previousBalance;

    if (input.type === 'DEPOSIT') {
      newBalance = previousBalance + amount;
    } else if (input.type === 'WITHDRAWAL') {
      if (amount > previousBalance) {
        throw new Error(
          `សមតុល្យមិនគ្រប់គ្រាន់សម្រាប់ការដកប្រាក់ (មាន: ${previousBalance} KHR, ស្នើសុំ: ${amount} KHR) / Insufficient balance for withdrawal (available: ${previousBalance} KHR, requested: ${amount} KHR).`
        );
      }
      newBalance = previousBalance - amount;
    } else {
      newBalance = amount;
    }

    const now = Date.now();
    const { dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const txId = generateUniqueCode('TX-');
    const paymentMethod = (input.paymentMethod || 'Owner Treasury / Cash').trim();
    const refText = input.paymentReference?.trim() || '';
    const isExternalBankDeposit =
      input.type === 'DEPOSIT' && /aba|wing|acleda|truemoney/i.test(paymentMethod);
    if (isExternalBankDeposit && !refText) {
      throw new Error(
        'សូមបញ្ចូលលេខយោងធនាគារដែលបានផ្ទៀងផ្ទាត់ / Payment verification required: please provide a valid payment reference.'
      );
    }
    if (isExternalBankDeposit && refText) {
      const dupRef = await this.db
        .prepare(
          `SELECT transaction_id FROM transactions WHERE type = 'DEPOSIT' AND note LIKE ? LIMIT 1`
        )
        .bind(`[Ref: ${refText}]%`)
        .first<DbRow>();
      if (dupRef) {
        throw new Error(
          `លេខយោងទូទាត់នេះត្រូវបានប្រើរួចហើយ (${refText}) / Invalid or duplicate payment reference: ${refText} was already used.`
        );
      }
    }
    const noteText = input.note?.trim() || '';
    const combinedNote = refText
      ? noteText
        ? `[Ref: ${refText}] ${noteText}`
        : `[Ref: ${refText}]`
      : noteText || null;

    if (input.type === 'WITHDRAWAL') {
      const debited = await this.db
        .prepare(`UPDATE accounts SET balance = balance - ?, updated_at = ? WHERE id = ? AND balance >= ? AND status = 'ACTIVE'`)
        .bind(amount, now, input.userId, amount)
        .run();
      if ((debited.meta?.changes || 0) !== 1) {
        throw new Error(
          'ប្រតិបត្តិការដកប្រាក់ត្រូវបានបដិសេធដោយសារសមតុល្យផ្លាស់ប្តូរ / Withdrawal aborted: insufficient balance or inactive account.'
        );
      }
      await this.db.batch([
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id,
              related_user_id, related_username, client_request_id, timestamp, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            txId,
            input.userId,
            String(targetRow.name),
            String(targetRow.role),
            input.type,
            amount,
            previousBalance,
            newBalance,
            paymentMethod,
            combinedNote,
            owner.username,
            owner.id,
            owner.username,
            reqId,
            now,
            dateTimeYmdHm
          ),
        this.auditLogStmt(
          owner.id,
          owner.username,
          `CASHIER_${input.type}`,
          input.userId,
          `${input.type} ${amount} KHR via ${paymentMethod} for ${String(targetRow.username)} (${previousBalance} -> ${newBalance})${refText ? ` [Ref: ${refText}]` : ''}.`,
          now
        ),
      ]);
    } else {
      const updateStmt =
        input.type === 'DEPOSIT'
          ? this.db
              .prepare(`UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ? AND status = 'ACTIVE'`)
              .bind(amount, now, input.userId)
          : this.db
              .prepare(`UPDATE accounts SET balance = ?, updated_at = ? WHERE id = ? AND status = 'ACTIVE'`)
              .bind(newBalance, now, input.userId);

      await this.db.batch([
        updateStmt,
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id,
              related_user_id, related_username, client_request_id, timestamp, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            txId,
            input.userId,
            String(targetRow.name),
            String(targetRow.role),
            input.type,
            amount,
            previousBalance,
            newBalance,
            paymentMethod,
            combinedNote,
            owner.username,
            owner.id,
            owner.username,
            reqId,
            now,
            dateTimeYmdHm
          ),
        this.auditLogStmt(
          owner.id,
          owner.username,
          `CASHIER_${input.type}`,
          input.userId,
          `${input.type} ${amount} KHR via ${paymentMethod} for ${String(targetRow.username)} (${previousBalance} -> ${newBalance})${refText ? ` [Ref: ${refText}]` : ''}.`,
          now
        ),
      ]);
    }

    const updatedAccount = await this.getAccountById(input.userId);
    const txRow = await this.db
      .prepare(`SELECT * FROM transactions WHERE transaction_id = ?`)
      .bind(txId)
      .first<DbRow>();
    if (!updatedAccount || !txRow) {
      throw new Error('Transaction failed.');
    }

    return {
      transaction: this.mapTransactionRow(txRow),
      account: updatedAccount,
    };
  }

  // =========================================================================
  // BETTING (ATOMIC SERVER-VALIDATED WAGERS)
  // =========================================================================

  async placePlayerBet(
    player: AppUser,
    input: {
      channels: ChannelLetter[];
      numbers: string[];
      stakePerUnit: number;
      clientRequestId?: string;
    }
  ): Promise<{ ticket: BetTicket; newBalance: number; duplicate: boolean }> {
    const meta = await this.getPersistedMeta();
    const config = meta.systemConfig;
    const currentRoundId = `26292#${meta.currentRoundNumber}`;

    if (!config.isSystemOpen) {
      throw new Error('Lottery betting is currently paused by the Owner.');
    }
    if (meta.isDrawing) {
      throw new Error('Draw is currently in progress. Please wait for the next round.');
    }
    const nowCheck = Date.now();
    const remainingSeconds = Math.ceil((meta.roundEndTime - nowCheck) / 1000);
    if (nowCheck >= meta.roundEndTime || remainingSeconds <= 10) {
      throw new Error('BETTING_CLOSED: Betting Closed — Wait for Next Round.');
    }

    const validChannels: ChannelLetter[] = ['A', 'B', 'C', 'D', 'E'];
    const channels = Array.from(new Set(input.channels || [])).filter((c): c is ChannelLetter =>
      validChannels.includes(c)
    );
    if (channels.length === 0) {
      throw new Error('At least one valid channel (A-E) must be selected.');
    }

    const numbers = Array.from(
      new Set((input.numbers || []).map((n) => String(n).trim().padStart(2, '0')))
    ).filter((n) => /^(0[1-9]|[1-9][0-9])$/.test(n));
    if (numbers.length === 0) {
      throw new Error('At least one valid number (01-99) must be selected.');
    }

    const stakePerUnit = Math.round(Number(input.stakePerUnit));
    if (!Number.isFinite(stakePerUnit) || stakePerUnit <= 0) {
      throw new Error('Stake per unit must be a positive amount.');
    }
    if (stakePerUnit < config.minBetAmount) {
      throw new Error(`Minimum stake per unit is ${config.minBetAmount} KHR.`);
    }
    if (stakePerUnit > config.maxBetAmount) {
      throw new Error(`Maximum stake per unit is ${config.maxBetAmount} KHR.`);
    }

    const totalBetsCount = channels.length * numbers.length;
    const totalCost = totalBetsCount * stakePerUnit;
    if (!Number.isFinite(totalCost) || totalCost <= 0) {
      throw new Error('Invalid total bet cost.');
    }

    const clientReqId = input.clientRequestId?.trim() || null;

    if (clientReqId) {
      const existingTicket = await this.db
        .prepare(
          `SELECT t.*, a.username
           FROM bet_tickets t
           LEFT JOIN accounts a ON a.id = t.user_id
           WHERE t.client_request_id = ? LIMIT 1`
        )
        .bind(clientReqId)
        .first<DbRow>();
      if (existingTicket) {
        const freshAccount = await this.db
          .prepare(`SELECT balance FROM accounts WHERE id = ?`)
          .bind(player.id)
          .first<{ balance: number }>();
        return {
          ticket: this.mapTicketRow(existingTicket),
          newBalance: Number(freshAccount?.balance || 0),
          duplicate: true,
        };
      }
    }

    const accRow = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? AND role = 'PLAYER'`)
      .bind(player.id)
      .first<DbRow>();
    if (!accRow) {
      throw new Error('Player account not found.');
    }
    if (String(accRow.status) !== 'ACTIVE') {
      throw new Error('Account is disabled and cannot place bets.');
    }

    const currentBalance = Number(accRow.balance) || 0;
    if (currentBalance < totalCost) {
      throw new Error(
        `Insufficient wallet balance (available: ${currentBalance} KHR, required: ${totalCost} KHR).`
      );
    }

    const now = Date.now();
    const { dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const newBalance = currentBalance - totalCost;
    const ticketId = generateUniqueCode('TK-');

    try {
      // Uses SQLite CHECK(balance >= 0) + UNIQUE(client_request_id) inside D1 batch() for atomic rollback
      await this.db.batch([
        this.db
          .prepare(`UPDATE accounts SET balance = balance - ?, updated_at = ? WHERE id = ?`)
          .bind(totalCost, now, player.id),
        this.db
          .prepare(
            `INSERT INTO bet_tickets (
              ticket_id, client_request_id, user_id, round_id, created_at, timestamp,
              channels_json, numbers_json, stake_per_unit, total_bets_count,
              total_cost, status, won_amount, winning_hits_json, settled_at, payout_credited
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, '[]', NULL, 0)`
          )
          .bind(
            ticketId,
            clientReqId,
            player.id,
            currentRoundId,
            dateTimeYmdHm,
            now,
            JSON.stringify(channels),
            JSON.stringify(numbers),
            stakePerUnit,
            totalBetsCount,
            totalCost
          ),
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id, timestamp, created_at
            ) VALUES (?, ?, ?, 'PLAYER', 'BET', ?, ?, ?, 'Lottery Wager', ?, 'SYSTEM', ?, ?)`
          )
          .bind(
            generateUniqueCode('TX-'),
            player.id,
            String(accRow.name),
            totalCost,
            currentBalance,
            newBalance,
            `Bet ${ticketId} on round ${currentRoundId} (${channels.join(',')} x ${numbers.length} nums)`,
            now,
            dateTimeYmdHm
          ),
      ]);
    } catch (err) {
      if (clientReqId) {
        const dupTicket = await this.db
          .prepare(
            `SELECT t.*, a.username
             FROM bet_tickets t
             LEFT JOIN accounts a ON a.id = t.user_id
             WHERE t.client_request_id = ? LIMIT 1`
          )
          .bind(clientReqId)
          .first<DbRow>();
        if (dupTicket) {
          const freshAccount = await this.db
            .prepare(`SELECT balance FROM accounts WHERE id = ?`)
            .bind(player.id)
            .first<{ balance: number }>();
          return {
            ticket: this.mapTicketRow(dupTicket),
            newBalance: Number(freshAccount?.balance || 0),
            duplicate: true,
          };
        }
      }
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('CHECK') || msg.includes('balance')) {
        throw new Error('Insufficient wallet balance for this bet.');
      }
      throw err;
    }

    const ticketRow = await this.db
      .prepare(
        `SELECT t.*, a.username
         FROM bet_tickets t
         LEFT JOIN accounts a ON a.id = t.user_id
         WHERE t.ticket_id = ?`
      )
      .bind(ticketId)
      .first<DbRow>();
    const freshAccount = await this.db
      .prepare(`SELECT balance FROM accounts WHERE id = ?`)
      .bind(player.id)
      .first<{ balance: number }>();

    if (!ticketRow) throw new Error('Failed to create bet ticket.');

    return {
      ticket: this.mapTicketRow(ticketRow),
      newBalance: Number(freshAccount?.balance ?? newBalance),
      duplicate: false,
    };
  }

  async voidPendingTicket(
    owner: AppUser,
    ticketId: string
  ): Promise<{ ticket: BetTicket; refundedAmount: number }> {
    const now = Date.now();
    const { dateTimeYmdHm } = formatDateTimeNow(new Date(now));

    const ticketRow = await this.db
      .prepare(`SELECT * FROM bet_tickets WHERE ticket_id = ? AND status = 'PENDING'`)
      .bind(ticketId)
      .first<DbRow>();
    if (!ticketRow) {
      throw new Error('Ticket not found or already settled/voided.');
    }

    const userId = String(ticketRow.user_id);
    const refund = Number(ticketRow.total_cost) || 0;
    const accRow = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ?`)
      .bind(userId)
      .first<DbRow>();

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE bet_tickets SET status = 'VOID', won_amount = 0, settled_at = ?, payout_credited = 1
           WHERE ticket_id = ? AND status = 'PENDING'`
        )
        .bind(now, ticketId),
    ];

    if (accRow) {
      const prevBal = Number(accRow.balance) || 0;
      const nextBal = prevBal + refund;
      stmts.push(
        this.db
          .prepare(`UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`)
          .bind(refund, now, userId),
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id, timestamp, created_at
            ) VALUES (?, ?, ?, 'PLAYER', 'REFUND', ?, ?, ?, 'Ticket Void', ?, ?, ?, ?)`
          )
          .bind(
            generateUniqueCode('TX-'),
            userId,
            String(accRow.name),
            refund,
            prevBal,
            nextBal,
            `Refund voided ticket ${ticketId}`,
            owner.username,
            now,
            dateTimeYmdHm
          )
      );
    }

    stmts.push(
      this.auditLogStmt(
        owner.id,
        owner.username,
        'VOID_TICKET',
        ticketId,
        `Voided ticket ${ticketId} for player ${userId} and refunded ${refund} KHR.`,
        now
      )
    );

    await this.db.batch(stmts);

    const updated = await this.db
      .prepare(`SELECT * FROM bet_tickets WHERE ticket_id = ?`)
      .bind(ticketId)
      .first<DbRow>();
    if (!updated) throw new Error('Ticket not found after void.');
    return { ticket: this.mapTicketRow(updated), refundedAmount: refund };
  }

  async getPlayerTickets(userId: string, limit = 10000): Promise<BetTicket[]> {
    const res = await this.db
      .prepare(
        `SELECT t.*, a.username
         FROM bet_tickets t
         LEFT JOIN accounts a ON a.id = t.user_id
         WHERE t.user_id = ?
         ORDER BY t.timestamp DESC
         LIMIT ?`
      )
      .bind(userId, limit)
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapTicketRow(r));
  }

  async getRoundTickets(roundId: string, limit = 100): Promise<BetTicket[]> {
    const res = await this.db
      .prepare(
        `SELECT t.*, a.username
         FROM bet_tickets t
         LEFT JOIN accounts a ON a.id = t.user_id
         WHERE t.round_id = ?
         ORDER BY t.timestamp DESC
         LIMIT ?`
      )
      .bind(roundId, limit)
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapTicketRow(r));
  }

  async getAllTickets(): Promise<BetTicket[]> {
    const res = await this.db
      .prepare(
        `SELECT t.*, a.username
         FROM bet_tickets t
         LEFT JOIN accounts a ON a.id = t.user_id
         ORDER BY t.timestamp DESC
         LIMIT 500`
      )
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapTicketRow(r));
  }

  async getPlayerTransactions(userId: string, limit = 200): Promise<BalanceTransaction[]> {
    const res = await this.db
      .prepare(`SELECT * FROM transactions WHERE user_id = ? ORDER BY timestamp DESC LIMIT ?`)
      .bind(userId, limit)
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapTransactionRow(r));
  }

  async getAllTransactions(): Promise<BalanceTransaction[]> {
    const res = await this.db
      .prepare(`SELECT * FROM transactions ORDER BY timestamp DESC LIMIT 500`)
      .all<DbRow>();
    return (res.results || []).map((r) => this.mapTransactionRow(r));
  }

  // =========================================================================
  // ROUNDS, AUTHORITATIVE TIMING, SETTLEMENT, & SYSTEM CONFIG
  // =========================================================================

  async getPersistedMeta(): Promise<PersistedRoundMeta> {
    let row = await this.db
      .prepare(`SELECT * FROM system_config WHERE id = 1`)
      .first<DbRow>();
    if (!row) {
      await this.ensureSystemConfigRow();
      row = (await this.db
        .prepare(`SELECT * FROM system_config WHERE id = 1`)
        .first<DbRow>())!;
    }

    let activeDraw: ActiveDrawState | null = null;
    if (row.active_draw_json) {
      try {
        activeDraw = JSON.parse(String(row.active_draw_json));
      } catch {
        activeDraw = null;
      }
    }

    return {
      currentRoundNumber: Number(row.current_round_number) || 149,
      roundStartTime: Number(row.round_start_time) || Date.now(),
      roundEndTime: Number(row.round_end_time) || Date.now() + 300000,
      forcedNextNumbers: row.forced_numbers_json
        ? JSON.parse(String(row.forced_numbers_json))
        : null,
      isDrawing: Number(row.is_drawing) === 1 && activeDraw !== null,
      activeDraw,
      systemConfig: {
        payoutRate: Number(row.payout_rate) || 91,
        drawIntervalSeconds: Number(row.draw_interval_seconds) || 300,
        minBetAmount: Number(row.min_bet_amount) || 100,
        maxBetAmount: Number(row.max_bet_amount) || 5000000,
        isSystemOpen: Number(row.is_system_open) === 1,
        autoDrawEnabled: Number(row.auto_draw_enabled) === 1,
      },
    };
  }

  async getPastRounds(limit = 50): Promise<RoundResult[]> {
    const res = await this.db
      .prepare(`SELECT * FROM rounds ORDER BY timestamp DESC LIMIT ?`)
      .bind(limit)
      .all<DbRow>();
    return (res.results || []).map((r) => ({
      roundId: String(r.round_id),
      drawTime: String(r.draw_time),
      date: String(r.date),
      numbers: {
        A: String(r.num_a),
        B: String(r.num_b),
        C: String(r.num_c),
        D: String(r.num_d),
        E: String(r.num_e),
      },
      timestamp: Number(r.timestamp) || 0,
    }));
  }

  async startServerDraw(triggeredBy?: AppUser): Promise<ActiveDrawState | null> {
    const meta = await this.getPersistedMeta();
    if (meta.isDrawing && meta.activeDraw) {
      return meta.activeDraw;
    }

    const currentRoundId = `26292#${meta.currentRoundNumber}`;
    const winningNumbers: Record<ChannelLetter, string> = meta.forcedNextNumbers || {
      A: getCryptoRandomLotteryNumber(),
      B: getCryptoRandomLotteryNumber(),
      C: getCryptoRandomLotteryNumber(),
      D: getCryptoRandomLotteryNumber(),
      E: getCryptoRandomLotteryNumber(),
    };

    const now = Date.now();
    const activeDraw: ActiveDrawState = {
      roundId: currentRoundId,
      numbers: winningNumbers,
      startTime: now,
    };

    const updateRes = await this.db
      .prepare(
        `UPDATE system_config
         SET is_drawing = 1, active_draw_json = ?
         WHERE id = 1 AND (is_drawing IS NULL OR is_drawing = 0)`
      )
      .bind(JSON.stringify(activeDraw))
      .run();

    if ((updateRes.meta?.changes || 0) === 0) {
      const latest = await this.getPersistedMeta();
      return latest.activeDraw;
    }

    if (triggeredBy) {
      await this.auditLogStmt(
        triggeredBy.id,
        triggeredBy.username,
        'TRIGGER_MANUAL_DRAW',
        currentRoundId,
        `Owner triggered manual draw for round ${currentRoundId}.`,
        now
      ).run();
    }

    return activeDraw;
  }

  async settleRoundAtomic(
    roundId: string,
    numbers: Record<ChannelLetter, string>
  ): Promise<{
    alreadySettled: boolean;
    round: RoundResult;
    settledCount: number;
    totalPayout: number;
    nextRoundNumber: number;
    roundStartTime: number;
    roundEndTime: number;
  }> {
    const now = Date.now();
    const { dateDmy, timeHm, dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const meta = await this.getPersistedMeta();

    const existingRound = await this.db
      .prepare(`SELECT * FROM rounds WHERE round_id = ? LIMIT 1`)
      .bind(roundId)
      .first<DbRow>();

    if (existingRound) {
      if (meta.isDrawing) {
        const nextRoundNumber = meta.currentRoundNumber + 1;
        const durationMs = meta.systemConfig.drawIntervalSeconds * 1000;
        await this.db
          .prepare(
            `UPDATE system_config
             SET forced_numbers_json = NULL,
                 is_drawing = 0,
                 active_draw_json = NULL,
                 current_round_number = ?,
                 round_start_time = ?,
                 round_end_time = ?
             WHERE id = 1 AND is_drawing = 1`
          )
          .bind(nextRoundNumber, now, now + durationMs)
          .run();
      }
      return {
        alreadySettled: true,
        round: {
          roundId: String(existingRound.round_id),
          drawTime: String(existingRound.draw_time),
          date: String(existingRound.date),
          numbers: {
            A: String(existingRound.num_a),
            B: String(existingRound.num_b),
            C: String(existingRound.num_c),
            D: String(existingRound.num_d),
            E: String(existingRound.num_e),
          },
          timestamp: Number(existingRound.timestamp),
        },
        settledCount: 0,
        totalPayout: 0,
        nextRoundNumber: meta.currentRoundNumber,
        roundStartTime: meta.roundStartTime,
        roundEndTime: meta.roundEndTime,
      };
    }

    const pendingRes = await this.db
      .prepare(`SELECT * FROM bet_tickets WHERE round_id = ? AND status = 'PENDING' AND payout_credited = 0`)
      .bind(roundId)
      .all<DbRow>();
    const pendingRows = pendingRes.results || [];

    let settledCount = 0;
    let totalPayout = 0;
    const payoutRate = meta.systemConfig.payoutRate;

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO rounds (round_id, draw_time, date, num_a, num_b, num_c, num_d, num_e, timestamp, settled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
        )
        .bind(roundId, timeHm, dateDmy, numbers.A, numbers.B, numbers.C, numbers.D, numbers.E, now),
    ];

    const accountBalanceCache = new Map<string, { name: string; balance: number }>();

    for (const row of pendingRows) {
      const ticket = this.mapTicketRow(row);
      const hits: Array<{ channel: ChannelLetter; number: string; winAmount: number }> = [];

      for (const ch of ticket.channels) {
        const outcome = numbers[ch];
        if (ticket.numbers.includes(outcome)) {
          const winAmt = ticket.stakePerUnit * payoutRate;
          hits.push({ channel: ch, number: outcome, winAmount: winAmt });
        }
      }

      const totalWon = hits.reduce((sum, h) => sum + h.winAmount, 0);
      const finalStatus = totalWon > 0 ? 'WON' : 'LOST';

      stmts.push(
        this.db
          .prepare(
            `UPDATE bet_tickets
             SET status = ?, won_amount = ?, winning_hits_json = ?, settled_at = ?, payout_credited = 1
             WHERE ticket_id = ? AND status = 'PENDING' AND payout_credited = 0`
          )
          .bind(finalStatus, totalWon, JSON.stringify(hits), now, ticket.ticketId)
      );

      settledCount += 1;

      if (totalWon > 0) {
        totalPayout += totalWon;
        let acc = accountBalanceCache.get(ticket.userId);
        if (!acc) {
          const accRow = await this.db
            .prepare(`SELECT name, balance FROM accounts WHERE id = ?`)
            .bind(ticket.userId)
            .first<DbRow>();
          if (accRow) {
            acc = { name: String(accRow.name), balance: Number(accRow.balance) || 0 };
            accountBalanceCache.set(ticket.userId, acc);
          }
        }
        if (acc) {
          const prevBal = acc.balance;
          const nextBal = prevBal + totalWon;
          acc.balance = nextBal;

          stmts.push(
            this.db
              .prepare(`UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`)
              .bind(totalWon, now, ticket.userId),
            this.db
              .prepare(
                `INSERT INTO transactions (
                  transaction_id, user_id, user_name, user_role, type, amount,
                  previous_balance, new_balance, payment_method, note, admin_id, timestamp, created_at
                ) VALUES (?, ?, ?, 'PLAYER', 'PAYOUT', ?, ?, ?, 'Lottery Payout', ?, 'SYSTEM', ?, ?)`
              )
              .bind(
                generateUniqueCode('TX-'),
                ticket.userId,
                acc.name,
                totalWon,
                prevBal,
                nextBal,
                `Win payout for ticket ${ticket.ticketId} (${roundId})`,
                now,
                dateTimeYmdHm
              )
          );
        }
      }
    }

    const nextRoundNumber = meta.currentRoundNumber + 1;
    const durationMs = meta.systemConfig.drawIntervalSeconds * 1000;
    const nextStart = now;
    const nextEnd = now + durationMs;

    stmts.push(
      this.db
        .prepare(
          `UPDATE system_config
           SET forced_numbers_json = NULL,
               is_drawing = 0,
               active_draw_json = NULL,
               current_round_number = ?,
               round_start_time = ?,
               round_end_time = ?
           WHERE id = 1`
        )
        .bind(nextRoundNumber, nextStart, nextEnd),
      this.auditLogStmt(
        'SYSTEM',
        'SYSTEM',
        'ROUND_SETTLED',
        roundId,
        `Round ${roundId} settled (${numbers.A}-${numbers.B}-${numbers.C}-${numbers.D}-${numbers.E}). Settled ${settledCount} ticket(s), total payouts: ${totalPayout} KHR.`,
        now
      )
    );

    try {
      await this.db.batch(stmts);
    } catch (err) {
      // If a concurrent request already inserted rounds.round_id, return idempotently
      const settledByPeer = await this.db
        .prepare(`SELECT * FROM rounds WHERE round_id = ? LIMIT 1`)
        .bind(roundId)
        .first<DbRow>();
      if (settledByPeer) {
        const latestMeta = await this.getPersistedMeta();
        return {
          alreadySettled: true,
          round: {
            roundId: String(settledByPeer.round_id),
            drawTime: String(settledByPeer.draw_time),
            date: String(settledByPeer.date),
            numbers: {
              A: String(settledByPeer.num_a),
              B: String(settledByPeer.num_b),
              C: String(settledByPeer.num_c),
              D: String(settledByPeer.num_d),
              E: String(settledByPeer.num_e),
            },
            timestamp: Number(settledByPeer.timestamp),
          },
          settledCount: 0,
          totalPayout: 0,
          nextRoundNumber: latestMeta.currentRoundNumber,
          roundStartTime: latestMeta.roundStartTime,
          roundEndTime: latestMeta.roundEndTime,
        };
      }
      throw err;
    }

    return {
      alreadySettled: false,
      round: {
        roundId,
        drawTime: timeHm,
        date: dateDmy,
        numbers,
        timestamp: now,
      },
      settledCount,
      totalPayout,
      nextRoundNumber,
      roundStartTime: nextStart,
      roundEndTime: nextEnd,
    };
  }

  /**
   * Authoritative server-time clock tick for stateless Cloudflare Workers.
   * Ensures countdown expiry -> draw -> settlement runs reliably on server time.
   */
  async tickAuthoritativeRound(drawDurationMs: number): Promise<PersistedRoundMeta> {
    let meta = await this.getPersistedMeta();
    const now = Date.now();

    if (meta.isDrawing && meta.activeDraw) {
      if (now - meta.activeDraw.startTime >= drawDurationMs) {
        await this.settleRoundAtomic(meta.activeDraw.roundId, meta.activeDraw.numbers);
        meta = await this.getPersistedMeta();
      }
      return meta;
    }

    if (meta.systemConfig.isSystemOpen && meta.systemConfig.autoDrawEnabled && now >= meta.roundEndTime) {
      await this.startServerDraw();
      meta = await this.getPersistedMeta();
    }

    return meta;
  }

  async setForcedNextNumbers(
    owner: AppUser,
    numbers: Record<ChannelLetter, string> | null
  ): Promise<Record<ChannelLetter, string> | null> {
    let cleaned: Record<ChannelLetter, string> | null = null;
    if (numbers !== null) {
      const channels: ChannelLetter[] = ['A', 'B', 'C', 'D', 'E'];
      const result: Partial<Record<ChannelLetter, string>> = {};
      for (const ch of channels) {
        const raw = parseInt(String(numbers[ch]), 10);
        if (isNaN(raw) || raw < 1 || raw > 99) {
          throw new Error(`Invalid number for channel ${ch}. Must be between 01 and 99.`);
        }
        result[ch] = String(raw).padStart(2, '0');
      }
      cleaned = result as Record<ChannelLetter, string>;
    }

    await this.db.batch([
      this.db
        .prepare(`UPDATE system_config SET forced_numbers_json = ? WHERE id = 1`)
        .bind(cleaned ? JSON.stringify(cleaned) : null),
      this.auditLogStmt(
        owner.id,
        owner.username,
        cleaned ? 'SET_FORCED_NUMBERS' : 'CLEAR_FORCED_NUMBERS',
        undefined,
        cleaned
          ? `Set preset draw numbers: A=${cleaned.A}, B=${cleaned.B}, C=${cleaned.C}, D=${cleaned.D}, E=${cleaned.E}.`
          : 'Cleared preset draw numbers (returned to random auto draw).'
      ),
    ]);

    return cleaned;
  }

  async updateSystemConfig(
    owner: AppUser,
    patch: Partial<SystemConfig>
  ): Promise<PersistedRoundMeta> {
    const current = await this.getPersistedMeta();
    const cfg = current.systemConfig;

    const payoutRate =
      patch.payoutRate !== undefined
        ? Math.max(1, Math.min(99, Math.round(Number(patch.payoutRate))))
        : cfg.payoutRate;
    const drawIntervalSeconds =
      patch.drawIntervalSeconds !== undefined
        ? Math.max(10, Math.min(3600, Math.round(Number(patch.drawIntervalSeconds))))
        : cfg.drawIntervalSeconds;
    const minBetAmount =
      patch.minBetAmount !== undefined
        ? Math.max(10, Math.round(Number(patch.minBetAmount)))
        : cfg.minBetAmount;
    const maxBetAmount =
      patch.maxBetAmount !== undefined
        ? Math.max(minBetAmount, Math.round(Number(patch.maxBetAmount)))
        : Math.max(minBetAmount, cfg.maxBetAmount);
    const isSystemOpen =
      patch.isSystemOpen !== undefined ? Boolean(patch.isSystemOpen) : cfg.isSystemOpen;
    const autoDrawEnabled =
      patch.autoDrawEnabled !== undefined ? Boolean(patch.autoDrawEnabled) : cfg.autoDrawEnabled;

    let roundStartTime = current.roundStartTime;
    let roundEndTime = current.roundEndTime;
    if (patch.drawIntervalSeconds !== undefined && drawIntervalSeconds !== cfg.drawIntervalSeconds) {
      roundStartTime = Date.now();
      roundEndTime = roundStartTime + drawIntervalSeconds * 1000;
    }

    await this.db.batch([
      this.db
        .prepare(
          `UPDATE system_config
           SET payout_rate = ?,
               draw_interval_seconds = ?,
               min_bet_amount = ?,
               max_bet_amount = ?,
               is_system_open = ?,
               auto_draw_enabled = ?,
               round_start_time = ?,
               round_end_time = ?
           WHERE id = 1`
        )
        .bind(
          payoutRate,
          drawIntervalSeconds,
          minBetAmount,
          maxBetAmount,
          isSystemOpen ? 1 : 0,
          autoDrawEnabled ? 1 : 0,
          roundStartTime,
          roundEndTime
        ),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'UPDATE_SYSTEM_CONFIG',
        'system_config',
        `Updated config: payout=1:${payoutRate}, interval=${drawIntervalSeconds}s, minBet=${minBetAmount}, maxBet=${maxBetAmount}, open=${isSystemOpen}, autoDraw=${autoDrawEnabled}.`
      ),
    ]);

    return this.getPersistedMeta();
  }

  async deleteRound(owner: AppUser, roundId: string): Promise<void> {
    await this.db.batch([
      this.db.prepare(`DELETE FROM rounds WHERE round_id = ?`).bind(roundId),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'DELETE_ROUND',
        roundId,
        `Deleted round record ${roundId} from history.`
      ),
    ]);
  }

  private parseNextRoundNumber(rounds: RoundResult[]): number {
    if (!rounds || rounds.length === 0) return 149;
    let maxNum = 148;
    for (const r of rounds) {
      const m = r.roundId.match(/#(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return maxNum + 1;
  }

  async resetRoundHistory(owner: AppUser): Promise<void> {
    const now = Date.now();
    const meta = await this.getPersistedMeta();
    const nextNum = this.parseNextRoundNumber(INITIAL_PAST_ROUNDS);

    const stmts: D1PreparedStatement[] = [this.db.prepare(`DELETE FROM rounds`)];
    for (const r of INITIAL_PAST_ROUNDS) {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO rounds (round_id, draw_time, date, num_a, num_b, num_c, num_d, num_e, timestamp, settled)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          )
          .bind(
            r.roundId,
            r.drawTime,
            r.date,
            r.numbers.A,
            r.numbers.B,
            r.numbers.C,
            r.numbers.D,
            r.numbers.E,
            r.timestamp || now
          )
      );
    }

    stmts.push(
      this.db
        .prepare(
          `UPDATE system_config
           SET current_round_number = ?, forced_numbers_json = NULL, is_drawing = 0, active_draw_json = NULL, round_start_time = ?, round_end_time = ?
           WHERE id = 1`
        )
        .bind(nextNum, now, now + meta.systemConfig.drawIntervalSeconds * 1000),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'RESET_ROUND_HISTORY',
        undefined,
        'Reset round history to initial baseline.',
        now
      )
    );

    await this.db.batch(stmts);
  }

  // =========================================================================
  // FINANCIAL REPORTS & AUDIT LOGS
  // =========================================================================

  async computeFinancialReports(options?: {
    allowedPlayerIds?: Set<string>;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<FinancialReportsSummary> {
    const [allPlayers, ticketsRes, txRes] = await Promise.all([
      this.listPlayers(),
      this.db
        .prepare(
          `SELECT t.*, a.username, a.name AS account_name, a.nickname AS account_nickname
           FROM bet_tickets t
           LEFT JOIN accounts a ON a.id = t.user_id
           ORDER BY COALESCE(t.settled_at, t.timestamp) DESC, t.timestamp DESC`
        )
        .all<DbRow>(),
      this.db.prepare(`SELECT * FROM transactions ORDER BY timestamp DESC`).all<DbRow>(),
    ]);

    const allowedIds = options?.allowedPlayerIds;
    const dateFrom = options?.dateFrom?.trim() || '';
    const dateTo = options?.dateTo?.trim() || '';
    const players = allowedIds ? allPlayers.filter((p) => allowedIds.has(p.id)) : allPlayers;

    const allTicketRows = (ticketsRes.results || []).filter((r) =>
      allowedIds ? allowedIds.has(String(r.user_id)) : true
    );
    const allTransactions = (txRes.results || [])
      .map((r) => this.mapTransactionRow(r))
      .filter((tx) => {
        if (allowedIds && !allowedIds.has(tx.userId)) return false;
        const txDate = formatCambodiaDateYmd(tx.timestamp || Date.now());
        if (dateFrom && txDate < dateFrom) return false;
        if (dateTo && txDate > dateTo) return false;
        return true;
      });

    let activePlayers = 0;
    let disabledPlayers = 0;
    let totalPlayerBalances = 0;

    const perPlayerMap = new Map<string, PlayerFinancialReport>();
    for (const p of players) {
      if (p.status === 'ACTIVE') activePlayers += 1;
      else disabledPlayers += 1;
      totalPlayerBalances += p.balance;
      perPlayerMap.set(p.id, {
        userId: p.id,
        username: p.username,
        name: p.name,
        status: p.status,
        balance: p.balance,
        totalBetsCount: 0,
        pendingBetsCount: 0,
        settledBetsCount: 0,
        totalStaked: 0,
        settledStaked: 0,
        totalWon: 0,
        playerNetProfitLoss: 0,
        ownerProfitLoss: 0,
        totalDeposited: 0,
        totalWithdrawn: 0,
      });
    }

    let pendingBetsCount = 0;
    let pendingBetsVolume = 0;
    let settledBetsCount = 0;
    let voidBetsCount = 0;
    let totalValidStakes = 0;
    let settledValidStakes = 0;
    let totalWinningPayouts = 0;

    interface DailyAcc {
      date: string;
      roundIds: Set<string>;
      playerIds: Set<string>;
      settledBetsCount: number;
      totalValidStakes: number;
      totalActualPayouts: number;
    }

    interface RoundAcc {
      date: string;
      roundId: string;
      playerIds: Set<string>;
      settledBetsCount: number;
      totalValidStakes: number;
      totalActualPayouts: number;
    }

    const dailyMap = new Map<string, DailyAcc>();
    const roundMap = new Map<string, RoundAcc>();
    const detailedBets: DetailedBetReportRow[] = [];

    for (const row of allTicketRows) {
      const t = this.mapTicketRow(row);
      const dateYmd = t.dateYmd || formatCambodiaDateYmd(t.settledAt ?? t.timestamp);
      if (dateFrom && dateYmd < dateFrom) continue;
      if (dateTo && dateYmd > dateTo) continue;
      const username = t.username || t.userId;
      const playerName = row.account_nickname
        ? `${String(row.account_nickname)} (${username})`
        : row.account_name
          ? String(row.account_name)
          : username;

      if (t.status === 'VOID') {
        voidBetsCount += 1;
        detailedBets.push({
          ticketId: t.ticketId,
          dateYmd,
          roundId: t.roundId,
          userId: t.userId,
          username,
          playerName,
          status: t.status,
          stake: t.totalCost,
          payout: 0,
          playerNetWinLoss: null,
          ownerNetWinLoss: null,
          channels: t.channels,
          numbers: t.numbers,
          createdAt: t.createdAt,
          timestamp: t.timestamp,
          settledAt: t.settledAt ?? null,
        });
        continue;
      }

      if (t.status === 'PENDING') {
        totalValidStakes += t.totalCost;
        pendingBetsCount += 1;
        pendingBetsVolume += t.totalCost;

        const pr = perPlayerMap.get(t.userId);
        if (pr) {
          pr.totalBetsCount += 1;
          pr.totalStaked += t.totalCost;
          pr.pendingBetsCount += 1;
        }

        detailedBets.push({
          ticketId: t.ticketId,
          dateYmd,
          roundId: t.roundId,
          userId: t.userId,
          username,
          playerName,
          status: t.status,
          stake: t.totalCost,
          payout: 0,
          playerNetWinLoss: null,
          ownerNetWinLoss: null,
          channels: t.channels,
          numbers: t.numbers,
          createdAt: t.createdAt,
          timestamp: t.timestamp,
          settledAt: null,
        });
        continue;
      }

      const stake = t.totalCost;
      const payout = t.wonAmount;
      const playerNet = payout - stake;
      const ownerNet = stake - payout;

      totalValidStakes += stake;
      settledBetsCount += 1;
      settledValidStakes += stake;
      totalWinningPayouts += payout;

      const pr = perPlayerMap.get(t.userId);
      if (pr) {
        pr.totalBetsCount += 1;
        pr.totalStaked += stake;
        pr.settledBetsCount += 1;
        pr.settledStaked += stake;
        pr.totalWon += payout;
      }

      let dayAcc = dailyMap.get(dateYmd);
      if (!dayAcc) {
        dayAcc = {
          date: dateYmd,
          roundIds: new Set<string>(),
          playerIds: new Set<string>(),
          settledBetsCount: 0,
          totalValidStakes: 0,
          totalActualPayouts: 0,
        };
        dailyMap.set(dateYmd, dayAcc);
      }
      dayAcc.roundIds.add(t.roundId);
      dayAcc.playerIds.add(t.userId);
      dayAcc.settledBetsCount += 1;
      dayAcc.totalValidStakes += stake;
      dayAcc.totalActualPayouts += payout;

      const roundKey = `${dateYmd}|${t.roundId}`;
      let rndAcc = roundMap.get(roundKey);
      if (!rndAcc) {
        rndAcc = {
          date: dateYmd,
          roundId: t.roundId,
          playerIds: new Set<string>(),
          settledBetsCount: 0,
          totalValidStakes: 0,
          totalActualPayouts: 0,
        };
        roundMap.set(roundKey, rndAcc);
      }
      rndAcc.playerIds.add(t.userId);
      rndAcc.settledBetsCount += 1;
      rndAcc.totalValidStakes += stake;
      rndAcc.totalActualPayouts += payout;

      detailedBets.push({
        ticketId: t.ticketId,
        dateYmd,
        roundId: t.roundId,
        userId: t.userId,
        username,
        playerName,
        status: t.status,
        stake,
        payout,
        playerNetWinLoss: playerNet,
        ownerNetWinLoss: ownerNet,
        channels: t.channels,
        numbers: t.numbers,
        createdAt: t.createdAt,
        timestamp: t.timestamp,
        settledAt: t.settledAt ?? null,
      });
    }

    let totalDeposits = 0;
    let totalWithdrawals = 0;

    for (const tx of allTransactions) {
      if (tx.type === 'DEPOSIT' || tx.type === 'TRANSFER_IN') {
        totalDeposits += tx.amount;
        const pr = perPlayerMap.get(tx.userId);
        if (pr) pr.totalDeposited += tx.amount;
      } else if (tx.type === 'WITHDRAWAL' || tx.type === 'RECOVER_OUT') {
        totalWithdrawals += tx.amount;
        const pr = perPlayerMap.get(tx.userId);
        if (pr) pr.totalWithdrawn += tx.amount;
      }
    }

    const playerReports: PlayerFinancialReport[] = Array.from(perPlayerMap.values()).map((pr) => ({
      ...pr,
      playerNetProfitLoss: pr.totalWon - pr.settledStaked,
      ownerProfitLoss: pr.settledStaked - pr.totalWon,
    }));

    const dailyReports: DailyFinancialReport[] = Array.from(dailyMap.values())
      .map((d) => ({
        date: d.date,
        roundsCount: d.roundIds.size,
        playersCount: d.playerIds.size,
        settledBetsCount: d.settledBetsCount,
        totalValidStakes: d.totalValidStakes,
        totalActualPayouts: d.totalActualPayouts,
        playerNetWinLoss: d.totalActualPayouts - d.totalValidStakes,
        ownerNetWinLoss: d.totalValidStakes - d.totalActualPayouts,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const extractRoundNum = (roundId: string): number => {
      const m = roundId.match(/#(\d+)/);
      return m ? parseInt(m[1], 10) : 0;
    };

    const roundReports: RoundFinancialReport[] = Array.from(roundMap.values())
      .map((r) => ({
        date: r.date,
        roundId: r.roundId,
        playersCount: r.playerIds.size,
        settledBetsCount: r.settledBetsCount,
        totalValidStakes: r.totalValidStakes,
        totalActualPayouts: r.totalActualPayouts,
        playerNetWinLoss: r.totalActualPayouts - r.totalValidStakes,
        ownerNetWinLoss: r.totalValidStakes - r.totalActualPayouts,
      }))
      .sort((a, b) => {
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return extractRoundNum(b.roundId) - extractRoundNum(a.roundId);
      });

    return {
      totalPlayers: players.length,
      activePlayers,
      disabledPlayers,
      totalPlayerBalances,
      pendingBetsCount,
      pendingBetsVolume,
      settledBetsCount,
      voidBetsCount,
      totalValidStakes,
      settledValidStakes,
      totalWinningPayouts,
      ownerProfitLoss: settledValidStakes - totalWinningPayouts,
      ownerRealizedProfitLoss: settledValidStakes - totalWinningPayouts,
      totalDeposits,
      totalWithdrawals,
      netCashflow: totalDeposits - totalWithdrawals,
      playerReports,
      dailyReports,
      roundReports,
      detailedBets,
    };
  }

  // =========================================================================
  // MASTER 1 / MASTER 2 HIERARCHY, WALLET TRANSFERS & SCOPED REPORTING
  // =========================================================================

  private async isManagedByMaster(master: AppUser, target: DbRow): Promise<boolean> {
    if (master.role === 'OWNER') return String(target.role) !== 'OWNER';
    const targetParentId = target.parent_id ? String(target.parent_id) : null;
    if (targetParentId === master.id) return true;
    if (master.role === 'MASTER_1' && String(target.role) === 'PLAYER' && targetParentId) {
      const parentRow = await this.db
        .prepare(`SELECT id, parent_id, role FROM accounts WHERE id = ? LIMIT 1`)
        .bind(targetParentId)
        .first<DbRow>();
      return Boolean(
        parentRow &&
          String(parentRow.role) === 'MASTER_2' &&
          String(parentRow.parent_id || '') === master.id
      );
    }
    return false;
  }

  async createHierarchicalAccount(
    actor: AppUser,
    input: {
      role: 'MASTER_1' | 'MASTER_2' | 'PLAYER';
      username?: string;
      usernameSuffix?: string;
      nickname?: string;
      password: string;
      status?: 'ACTIVE' | 'SUSPENDED';
      parentId?: string;
      canCreateSubMasters?: boolean;
      initialBalance?: number;
      phone?: string;
      notes?: string;
    }
  ): Promise<AppUser> {
    const targetRole = input.role;
    if (!['MASTER_1', 'MASTER_2', 'PLAYER'].includes(targetRole)) {
      throw new Error('Invalid target account role.');
    }

    if (actor.role === 'MASTER_2' && targetRole !== 'PLAYER') {
      throw new Error('Master 2 can only create Player accounts.');
    }
    if (actor.role === 'MASTER_1') {
      if (targetRole === 'MASTER_1') {
        throw new Error('Master 1 cannot create another Master 1.');
      }
      if (targetRole === 'MASTER_2' && actor.canCreateSubMasters === false) {
        throw new Error('Permission denied: Admin has disabled Master 2 creation for your account.');
      }
    }
    if (actor.role === 'PLAYER') {
      throw new Error('Players cannot create accounts.');
    }

    const cleanPassword = (input.password || '').trim();
    if (!cleanPassword || cleanPassword.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }

    let resolvedParentId: string | null = actor.id;
    let prefix: string | null = null;
    let cleanUsername = '';

    if (actor.role === 'OWNER') {
      if (input.parentId && input.parentId !== actor.id) {
        const parent = await this.getAccountById(input.parentId);
        if (!parent || !['MASTER_1', 'MASTER_2'].includes(parent.role)) {
          throw new Error('Selected Parent Master not found.');
        }
        if (targetRole === 'MASTER_2' && parent.role !== 'MASTER_1') {
          throw new Error('Master 2 parent must be a Master 1 account.');
        }
        resolvedParentId = parent.id;
        prefix = parent.username.toLowerCase();
      } else {
        resolvedParentId = actor.id;
      }
    } else {
      resolvedParentId = actor.id;
      prefix = actor.username.toLowerCase();
    }

    if (prefix) {
      const suffix = (input.usernameSuffix || '').trim();
      if (!suffix || suffix.length < 2 || !/^[a-zA-Z0-9_]+$/.test(suffix)) {
        throw new Error('Username suffix must be at least 2 alphanumeric/underscore characters.');
      }
      cleanUsername = `${prefix}${suffix}`;
    } else {
      cleanUsername = (input.username || input.usernameSuffix || '').trim();
      if (!cleanUsername || cleanUsername.length < 3 || !/^[a-zA-Z0-9_]+$/.test(cleanUsername)) {
        throw new Error('Username must be at least 3 alphanumeric/underscore characters.');
      }
    }

    const cleanNickname = (input.nickname || '').trim() || null;
    const displayName = cleanNickname || cleanUsername;
    const status: 'ACTIVE' | 'SUSPENDED' = input.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
    const canCreateSub =
      targetRole === 'MASTER_1' ? (input.canCreateSubMasters === false ? 0 : 1) : 1;

    const dup = await this.db
      .prepare(`SELECT id FROM accounts WHERE username_lower = ? LIMIT 1`)
      .bind(cleanUsername.toLowerCase())
      .first<{ id: string }>();
    if (dup) {
      throw new Error(`Username "${cleanUsername}" already exists.`);
    }

    const idPrefix =
      targetRole === 'MASTER_1' ? 'M1_' : targetRole === 'MASTER_2' ? 'M2_' : 'USR_';
    const cleanId = generateUniqueCode(idPrefix);
    const initialBalance =
      actor.role === 'OWNER' ? Math.max(0, Math.round(Number(input.initialBalance) || 0)) : 0;
    const now = Date.now();
    const { dateYmd, dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const pwHash = hashPassword(cleanPassword);

    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO accounts (
            id, username, username_lower, name, nickname, role, password_hash, balance, credit_limit,
            phone, status, commission_rate, notes, parent_id, created_by, can_create_sub_masters,
            username_prefix, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2000000, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          cleanId,
          cleanUsername,
          cleanUsername.toLowerCase(),
          displayName,
          cleanNickname,
          targetRole,
          pwHash,
          initialBalance,
          input.phone?.trim() || null,
          status,
          input.notes?.trim() || null,
          resolvedParentId,
          actor.id,
          canCreateSub,
          prefix,
          dateYmd,
          now
        ),
    ];

    if (initialBalance > 0 && actor.role === 'OWNER') {
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO transactions (
              transaction_id, user_id, user_name, user_role, type, amount,
              previous_balance, new_balance, payment_method, note, admin_id, timestamp, created_at
            ) VALUES (?, ?, ?, ?, 'DEPOSIT', ?, 0, ?, 'Admin Funding', 'Initial balance on account creation', ?, ?, ?)`
          )
          .bind(
            generateUniqueCode('TX-'),
            cleanId,
            displayName,
            targetRole,
            initialBalance,
            initialBalance,
            actor.username,
            now,
            dateTimeYmdHm
          )
      );
    }

    stmts.push(
      this.auditLogStmt(
        actor.id,
        actor.username,
        `CREATE_${targetRole}`,
        cleanId,
        `Created ${targetRole} ${cleanUsername}${cleanNickname ? ` (Nickname: ${cleanNickname})` : ''} under parent ${resolvedParentId}.`,
        now
      )
    );

    await this.db.batch(stmts);
    const created = await this.getAccountById(cleanId);
    if (!created) throw new Error('Failed to create account.');
    return created;
  }

  async updateAccountNickname(actor: AppUser, targetId: string, nickname: string): Promise<AppUser> {
    const row = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? LIMIT 1`)
      .bind(targetId)
      .first<DbRow>();
    if (!row) throw new Error('Account not found.');
    if (!(await this.isManagedByMaster(actor, row))) {
      throw new Error('Permission denied: account is outside your hierarchy.');
    }

    const cleanNickname = nickname.trim() || null;
    const displayName = cleanNickname || String(row.username);
    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET nickname = ?, name = ?, updated_at = ? WHERE id = ?`)
        .bind(cleanNickname, displayName, now, targetId),
      this.auditLogStmt(
        actor.id,
        actor.username,
        'UPDATE_NICKNAME',
        targetId,
        `Updated nickname for ${String(row.username)} to "${cleanNickname || '(cleared)'}".`,
        now
      ),
    ]);
    const updated = await this.getAccountById(targetId);
    if (!updated) throw new Error('Account not found.');
    return updated;
  }

  async updateMasterPermissions(
    owner: AppUser,
    targetId: string,
    canCreateSubMasters: boolean
  ): Promise<AppUser> {
    if (owner.role !== 'OWNER') throw new Error('Owner permission required.');
    const row = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? AND role = 'MASTER_1' LIMIT 1`)
      .bind(targetId)
      .first<DbRow>();
    if (!row) throw new Error('Master 1 account not found.');

    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET can_create_sub_masters = ?, updated_at = ? WHERE id = ?`)
        .bind(canCreateSubMasters ? 1 : 0, now, targetId),
      this.auditLogStmt(
        owner.id,
        owner.username,
        'UPDATE_MASTER_PERMISSIONS',
        targetId,
        `Set canCreateSubMasters=${canCreateSubMasters} for ${String(row.username)}.`,
        now
      ),
    ]);
    const updated = await this.getAccountById(targetId);
    if (!updated) throw new Error('Master 1 account not found.');
    return updated;
  }

  async resetManagedPassword(actor: AppUser, targetId: string, newPassword: string): Promise<void> {
    const clean = newPassword.trim();
    if (!clean || clean.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }
    const row = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? LIMIT 1`)
      .bind(targetId)
      .first<DbRow>();
    if (!row) throw new Error('Account not found.');
    if (!(await this.isManagedByMaster(actor, row))) {
      throw new Error('Permission denied: cannot reset password outside your hierarchy.');
    }
    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?`)
        .bind(hashPassword(clean), now, targetId),
      this.db.prepare(`UPDATE sessions SET revoked = 1 WHERE account_id = ?`).bind(targetId),
      this.auditLogStmt(
        actor.id,
        actor.username,
        'RESET_SUBORDINATE_PASSWORD',
        targetId,
        `Reset password for ${String(row.username)} (${String(row.role)}).`,
        now
      ),
    ]);
  }

  async toggleManagedStatus(
    actor: AppUser,
    targetId: string,
    explicitStatus?: 'ACTIVE' | 'SUSPENDED'
  ): Promise<AppUser> {
    const row = await this.db
      .prepare(`SELECT * FROM accounts WHERE id = ? LIMIT 1`)
      .bind(targetId)
      .first<DbRow>();
    if (!row) throw new Error('Account not found.');
    if (!(await this.isManagedByMaster(actor, row))) {
      throw new Error('Permission denied: cannot modify status outside your hierarchy.');
    }
    const nextStatus: 'ACTIVE' | 'SUSPENDED' =
      explicitStatus || (String(row.status) === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE');
    const now = Date.now();
    const stmts: D1PreparedStatement[] = [
      this.db
        .prepare(`UPDATE accounts SET status = ?, updated_at = ? WHERE id = ?`)
        .bind(nextStatus, now, targetId),
    ];
    if (nextStatus === 'SUSPENDED') {
      stmts.push(this.db.prepare(`UPDATE sessions SET revoked = 1 WHERE account_id = ?`).bind(targetId));
    }
    stmts.push(
      this.auditLogStmt(
        actor.id,
        actor.username,
        nextStatus === 'SUSPENDED' ? 'DISABLE_ACCOUNT' : 'ACTIVATE_ACCOUNT',
        targetId,
        `Changed status of ${String(row.username)} to ${nextStatus}.`,
        now
      )
    );
    await this.db.batch(stmts);
    const updated = await this.getAccountById(targetId);
    if (!updated) throw new Error('Account not found.');
    return updated;
  }

  async changeOwnMasterPassword(
    actor: AppUser,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    const cleanNew = newPassword.trim();
    if (!cleanNew || cleanNew.length < 4) {
      throw new Error('New password must be at least 4 characters.');
    }
    const row = await this.db
      .prepare(`SELECT id, username, password_hash FROM accounts WHERE id = ? LIMIT 1`)
      .bind(actor.id)
      .first<DbRow>();
    if (!row || !verifyPassword(currentPassword, String(row.password_hash))) {
      throw new Error('Current password is incorrect.');
    }
    const now = Date.now();
    await this.db.batch([
      this.db
        .prepare(`UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?`)
        .bind(hashPassword(cleanNew), now, actor.id),
      this.auditLogStmt(
        actor.id,
        actor.username,
        'CHANGE_OWN_PASSWORD',
        actor.id,
        `${actor.role} (${actor.username}) changed own password.`,
        now
      ),
    ]);
  }

  async processMasterTransfer(
    actor: AppUser,
    input: {
      targetId: string;
      type: 'DEPOSIT' | 'WITHDRAWAL';
      amount: number;
      note?: string;
      clientRequestId?: string;
    }
  ): Promise<{
    duplicate?: boolean;
    actorBalance: number;
    targetAccount: AppUser;
    transaction: BalanceTransaction;
  }> {
    if (!['MASTER_1', 'MASTER_2'].includes(actor.role)) {
      throw new Error('Only Master 1 or Master 2 can perform hierarchy wallet transfers.');
    }
    const amount = Math.round(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Transfer amount must be greater than 0.');
    }
    if (!['DEPOSIT', 'WITHDRAWAL'].includes(input.type)) {
      throw new Error('Invalid transfer type.');
    }

    const cleanReqId = input.clientRequestId?.trim() || undefined;
    if (cleanReqId) {
      const existingTx = await this.db
        .prepare(`SELECT * FROM transactions WHERE client_request_id = ? LIMIT 1`)
        .bind(`${cleanReqId}:ACTOR`)
        .first<DbRow>();
      if (existingTx) {
        const freshActor = (await this.getAccountById(actor.id)) || actor;
        const freshTarget = await this.getAccountById(input.targetId);
        if (!freshTarget) throw new Error('Target account not found.');
        return {
          duplicate: true,
          actorBalance: freshActor.balance,
          targetAccount: freshTarget,
          transaction: this.mapTransactionRow(existingTx),
        };
      }
    }

    const [freshActorRow, targetRow] = await Promise.all([
      this.db.prepare(`SELECT * FROM accounts WHERE id = ? LIMIT 1`).bind(actor.id).first<DbRow>(),
      this.db.prepare(`SELECT * FROM accounts WHERE id = ? LIMIT 1`).bind(input.targetId).first<DbRow>(),
    ]);

    if (!freshActorRow || String(freshActorRow.status) !== 'ACTIVE') {
      throw new Error('Master account is unavailable.');
    }
    if (!targetRow) {
      throw new Error('Target subordinate account not found.');
    }
    if (String(targetRow.parent_id || '') !== actor.id) {
      throw new Error('Permission denied: you can only transfer funds with your direct subordinates.');
    }
    const targetRole = this.parseRole(targetRow.role);
    if (actor.role === 'MASTER_2' && targetRole !== 'PLAYER') {
      throw new Error('Master 2 can only transfer funds with assigned Players.');
    }
    if (actor.role === 'MASTER_1' && !['MASTER_2', 'PLAYER'].includes(targetRole)) {
      throw new Error('Invalid target role for Master 1 transfer.');
    }

    const actorPrev = Number(freshActorRow.balance) || 0;
    const targetPrev = Number(targetRow.balance) || 0;
    const isFund = input.type === 'DEPOSIT';

    if (isFund && actorPrev < amount) {
      throw new Error(`Insufficient Master wallet balance (available: ${actorPrev} KHR).`);
    }
    if (!isFund && targetPrev < amount) {
      throw new Error(`Insufficient subordinate balance to recover (available: ${targetPrev} KHR).`);
    }

    const actorNew = isFund ? actorPrev - amount : actorPrev + amount;
    const targetNew = isFund ? targetPrev + amount : targetPrev - amount;
    const now = Date.now();
    const { dateTimeYmdHm } = formatDateTimeNow(new Date(now));
    const actorTxId = generateUniqueCode('TX-');
    const targetTxId = generateUniqueCode('TX-');
    const note = input.note?.trim() || null;

    const debitStmt = isFund
      ? this.db
          .prepare(`UPDATE accounts SET balance = balance - ?, updated_at = ? WHERE id = ? AND balance >= ?`)
          .bind(amount, now, actor.id, amount)
      : this.db
          .prepare(`UPDATE accounts SET balance = balance - ?, updated_at = ? WHERE id = ? AND balance >= ?`)
          .bind(amount, now, input.targetId, amount);

    const creditStmt = isFund
      ? this.db
          .prepare(`UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`)
          .bind(amount, now, input.targetId)
      : this.db
          .prepare(`UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ?`)
          .bind(amount, now, actor.id);

    const batchResults = await this.db.batch([
      debitStmt,
      creditStmt,
      this.db
        .prepare(
          `INSERT INTO transactions (
            transaction_id, user_id, user_name, user_role, type, amount,
            previous_balance, new_balance, payment_method, note, admin_id,
            related_user_id, related_username, client_request_id, timestamp, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Master Wallet', ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          actorTxId,
          actor.id,
          String(freshActorRow.name),
          actor.role,
          isFund ? 'TRANSFER_OUT' : 'RECOVER_IN',
          amount,
          actorPrev,
          actorNew,
          note,
          actor.username,
          String(targetRow.id),
          String(targetRow.username),
          cleanReqId ? `${cleanReqId}:ACTOR` : null,
          now,
          dateTimeYmdHm
        ),
      this.db
        .prepare(
          `INSERT INTO transactions (
            transaction_id, user_id, user_name, user_role, type, amount,
            previous_balance, new_balance, payment_method, note, admin_id,
            related_user_id, related_username, client_request_id, timestamp, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Master Wallet', ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          targetTxId,
          String(targetRow.id),
          String(targetRow.name),
          targetRole,
          isFund ? 'TRANSFER_IN' : 'RECOVER_OUT',
          amount,
          targetPrev,
          targetNew,
          note,
          actor.username,
          actor.id,
          actor.username,
          cleanReqId ? `${cleanReqId}:TARGET` : null,
          now,
          dateTimeYmdHm
        ),
      this.auditLogStmt(
        actor.id,
        actor.username,
        isFund ? 'MASTER_FUND_TRANSFER' : 'MASTER_RECOVER_FUNDS',
        String(targetRow.id),
        `${isFund ? 'Transferred' : 'Recovered'} ${amount} KHR ${isFund ? 'to' : 'from'} ${String(targetRow.username)} (${targetRole}).`,
        now
      ),
    ]);

    if ((batchResults[0]?.meta?.changes || 0) === 0) {
      throw new Error('Transfer aborted: insufficient balance.');
    }

    const updatedTarget = await this.getAccountById(input.targetId);
    const createdTx = await this.db
      .prepare(`SELECT * FROM transactions WHERE transaction_id = ? LIMIT 1`)
      .bind(actorTxId)
      .first<DbRow>();
    if (!updatedTarget || !createdTx) {
      throw new Error('Transfer verification failed.');
    }

    return {
      actorBalance: actorNew,
      targetAccount: updatedTarget,
      transaction: this.mapTransactionRow(createdTx),
    };
  }

  async getMasterStateData(
    actor: AppUser,
    options?: {
      scope?: 'DIRECT' | 'SUB_MASTER' | 'ALL';
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<{
    account: AppUser;
    subMasters: AppUser[];
    directPlayers: AppUser[];
    subMasterPlayers: AppUser[];
    walletSummary: {
      availableFunds: number;
      fundsReceived: number;
      fundsTransferredOut: number;
      fundsRecovered: number;
      authorizedDeposits: number;
      authorizedWithdrawals: number;
    };
    transactions: BalanceTransaction[];
    reports: FinancialReportsSummary;
    auditLogs: AuditLogEntry[];
  }> {
    const freshAccount = (await this.getAccountById(actor.id)) || actor;
    const allMasters = await this.listMasters();
    const allPlayers = await this.listPlayers();

    const subMasters =
      freshAccount.role === 'MASTER_1'
        ? allMasters.filter((m) => m.role === 'MASTER_2' && m.parentId === freshAccount.id)
        : [];
    const subMasterIds = new Set(subMasters.map((m) => m.id));

    const directPlayers = allPlayers.filter((p) => p.parentId === freshAccount.id);
    const subMasterPlayers =
      freshAccount.role === 'MASTER_1'
        ? allPlayers.filter((p) => p.parentId && subMasterIds.has(p.parentId))
        : [];

    const scope = freshAccount.role === 'MASTER_2' ? 'DIRECT' : options?.scope || 'ALL';
    const scopedPlayers =
      scope === 'DIRECT'
        ? directPlayers
        : scope === 'SUB_MASTER'
          ? subMasterPlayers
          : [...directPlayers, ...subMasterPlayers];

    const scopedPlayerIds = new Set(scopedPlayers.map((p) => p.id));
    const visibleAccountIds = new Set<string>([
      freshAccount.id,
      ...subMasters.map((m) => m.id),
      ...directPlayers.map((p) => p.id),
      ...subMasterPlayers.map((p) => p.id),
    ]);

    const dateFrom = options?.dateFrom?.trim() || '';
    const dateTo = options?.dateTo?.trim() || '';

    const [reports, txRes, auditRes] = await Promise.all([
      this.computeFinancialReports({
        allowedPlayerIds: scopedPlayerIds,
        dateFrom,
        dateTo,
      }),
      this.db.prepare(`SELECT * FROM transactions ORDER BY timestamp DESC`).all<DbRow>(),
      this.db.prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT 300`).all<DbRow>(),
    ]);

    const allTx = (txRes.results || [])
      .map((r) => this.mapTransactionRow(r))
      .filter((tx) => visibleAccountIds.has(tx.userId) || (tx.relatedUserId && visibleAccountIds.has(tx.relatedUserId)));

    const filteredTx = allTx.filter((tx) => {
      const txDate = formatCambodiaDateYmd(tx.timestamp || Date.now());
      if (dateFrom && txDate < dateFrom) return false;
      if (dateTo && txDate > dateTo) return false;
      return true;
    });

    let fundsReceived = 0;
    let fundsTransferredOut = 0;
    let fundsRecovered = 0;
    let authorizedDeposits = 0;
    let authorizedWithdrawals = 0;

    for (const tx of filteredTx) {
      if (tx.userId === freshAccount.id) {
        if (tx.type === 'DEPOSIT' || tx.type === 'TRANSFER_IN') fundsReceived += tx.amount;
        if (tx.type === 'TRANSFER_OUT') fundsTransferredOut += tx.amount;
        if (tx.type === 'RECOVER_IN') fundsRecovered += tx.amount;
      }
      if (scopedPlayerIds.has(tx.userId)) {
        if (tx.type === 'DEPOSIT' || tx.type === 'TRANSFER_IN') authorizedDeposits += tx.amount;
        if (tx.type === 'WITHDRAWAL' || tx.type === 'RECOVER_OUT') authorizedWithdrawals += tx.amount;
      }
    }

    const auditLogs: AuditLogEntry[] = (auditRes.results || [])
      .map((r) => ({
        id: Number(r.id),
        actorId: String(r.actor_id),
        actorUsername: String(r.actor_username),
        action: String(r.action),
        targetId: r.target_id ? String(r.target_id) : undefined,
        details: String(r.details),
        timestamp: Number(r.timestamp) || 0,
        createdAt: String(r.created_at),
      }))
      .filter(
        (log) =>
          visibleAccountIds.has(log.actorId) || (log.targetId ? visibleAccountIds.has(log.targetId) : false)
      )
      .slice(0, 120);

    return {
      account: freshAccount,
      subMasters,
      directPlayers,
      subMasterPlayers,
      walletSummary: {
        availableFunds: freshAccount.balance,
        fundsReceived,
        fundsTransferredOut,
        fundsRecovered,
        authorizedDeposits,
        authorizedWithdrawals,
      },
      transactions: filteredTx,
      reports,
      auditLogs,
    };
  }

  async getOfficialResultsFiltered(options?: {
    dateFrom?: string;
    dateTo?: string;
    roundQuery?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{
    results: Array<RoundResult & { dateYmd: string; settled: boolean }>;
    total: number;
    page: number;
    pageSize: number;
  }> {
    const res = await this.db
      .prepare(`SELECT * FROM rounds ORDER BY timestamp DESC`)
      .all<DbRow>();
    const dateFrom = options?.dateFrom?.trim() || '';
    const dateTo = options?.dateTo?.trim() || '';
    const roundQuery = (options?.roundQuery || '').trim().toLowerCase();
    const page = Math.max(1, Number(options?.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(options?.pageSize) || 20));

    const all = (res.results || [])
      .map((r) => {
        const ts = Number(r.timestamp) || 0;
        const dateYmd = formatCambodiaDateYmd(ts || Date.now());
        return {
          roundId: String(r.round_id),
          drawTime: String(r.draw_time),
          date: String(r.date),
          dateYmd,
          settled: Number(r.settled) !== 0,
          numbers: {
            A: String(r.num_a),
            B: String(r.num_b),
            C: String(r.num_c),
            D: String(r.num_d),
            E: String(r.num_e),
          } as Record<ChannelLetter, string>,
          timestamp: ts,
        };
      })
      .filter((item) => {
        if (dateFrom && item.dateYmd < dateFrom) return false;
        if (dateTo && item.dateYmd > dateTo) return false;
        if (roundQuery && !item.roundId.toLowerCase().includes(roundQuery)) return false;
        return true;
      });

    const start = (page - 1) * pageSize;
    return {
      results: all.slice(start, start + pageSize),
      total: all.length,
      page,
      pageSize,
    };
  }

  async getAuditLogs(limit = 150): Promise<AuditLogEntry[]> {
    const res = await this.db
      .prepare(`SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?`)
      .bind(limit)
      .all<DbRow>();
    return (res.results || []).map((r) => ({
      id: Number(r.id),
      actorId: String(r.actor_id),
      actorUsername: String(r.actor_username),
      action: String(r.action),
      targetId: r.target_id ? String(r.target_id) : undefined,
      details: String(r.details),
      timestamp: Number(r.timestamp) || 0,
      createdAt: String(r.created_at),
    }));
  }
}
