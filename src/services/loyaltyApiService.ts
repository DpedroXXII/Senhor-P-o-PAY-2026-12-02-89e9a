import { APP_CONFIG } from '../config/env';
import { getActiveBearerToken } from '../lib/firebase';
import {
  API_ENDPOINTS,
  type ClientWalletResponse,
  type StaffLookupResponse,
} from './backendContract';
import { refreshSessionCloud } from './cloudSyncService';
import type {
  AppDatabase,
  AuditLogEntry,
  CampaignItem,
  LedgerEntry,
  LedgerEntryType,
  PointLot,
  PosApiKey,
  ProgramRules,
  Reservation,
  SaleRecord,
  StaffRole,
  StaffUser,
  StoreInfo,
  VisitRating,
} from '../domain/types';

export type ApiActionResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

export interface DatabaseHealthStatus {
  ok: boolean;
  provider: 'supabase' | 'local_pglite' | 'postgres';
  sslEnabled: boolean;
  supabaseStorageConfigured: boolean;
  tablesCount?: number;
  error?: string;
}

function resolveEndpoint(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return APP_CONFIG.apiBaseUrl ? `${APP_CONFIG.apiBaseUrl}${path}` : path;
}

export function generateIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

async function fetchWithAuthRetry(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
    accept?: string;
  } = {}
): Promise<Response> {
  const send = async (tokenOverride?: string | null) => {
    const token =
      tokenOverride !== undefined ? tokenOverride : await getActiveBearerToken();
    const headers: Record<string, string> = {
      Accept: options.accept || 'application/json',
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    return fetch(resolveEndpoint(path), {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await send();
  if (response.status === 401) {
    const refreshed = await refreshSessionCloud();
    if (refreshed.ok && refreshed.data?.sessionToken) {
      response = await send(refreshed.data.sessionToken);
    }
  }
  return response;
}

async function requestSafe<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  } = {}
): Promise<ApiActionResult<T>> {
  try {
    const response = await fetchWithAuthRetry(path, options);
    const parsed = (await response.json().catch(() => ({}))) as T & {
      error?: string;
    };
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: parsed.error || `Erro HTTP ${response.status}`,
      };
    }
    return {
      ok: true,
      status: response.status,
      data: parsed,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error:
        error instanceof Error
          ? error.message
          : 'Falha de conexão com o servidor.',
    };
  }
}

export const loyaltyApiService = {
  // ---- Área do Cliente ----
  getWallet: () => requestSafe<ClientWalletResponse>(API_ENDPOINTS.meWallet),

  createReservation: (pointsToReserve: number, idempotencyKey?: string) =>
    requestSafe<{ ok: true; reservation: Reservation; db: AppDatabase }>(
      API_ENDPOINTS.meReservations,
      {
        method: 'POST',
        body: { pointsToReserve },
        idempotencyKey: idempotencyKey || generateIdempotencyKey('res-create'),
      }
    ),

  cancelReservation: (reservationId: string) =>
    requestSafe<{ ok: true; db: AppDatabase }>(
      API_ENDPOINTS.meReservationCancel(reservationId),
      { method: 'POST' }
    ),

  getLedger: (filters?: { type?: LedgerEntryType; days?: number }) => {
    const params = new URLSearchParams();
    if (filters?.type) params.set('type', filters.type);
    if (filters?.days) params.set('days', String(filters.days));
    const qs = params.toString();
    return requestSafe<{ ok: true; entries: LedgerEntry[] }>(
      `${API_ENDPOINTS.meLedger}${qs ? `?${qs}` : ''}`
    );
  },

  getExpiringLots: (days = 30) =>
    requestSafe<{
      ok: true;
      days: number;
      totalPointsExpiring: number;
      lots: PointLot[];
    }>(`${API_ENDPOINTS.meExpiringLots}?days=${encodeURIComponent(String(days))}`),

  submitVisitRating: (payload: {
    saleId?: string;
    cupomFiscal?: string;
    stars: number;
    comment?: string;
  }) =>
    requestSafe<{ ok: true; rating?: VisitRating; db: AppDatabase }>(
      API_ENDPOINTS.meVisitRatings,
      { method: 'POST', body: payload }
    ),

  // ---- Modo Atendente / Caixa ----
  staffLookupCustomer: (q: string) =>
    requestSafe<StaffLookupResponse>(
      `${API_ENDPOINTS.staffLookupCustomer}?q=${encodeURIComponent(q)}`
    ),

  staffRegisterPurchase: (
    payload: {
      memberId: string;
      cupomFiscal: string;
      totalReais: number;
      pointsPaidReais?: number;
    },
    idempotencyKey?: string
  ) =>
    requestSafe<{
      ok: true;
      sale: SaleRecord;
      pointsEarned: number;
      db: AppDatabase;
    }>(API_ENDPOINTS.staffPurchases, {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('staff-sale'),
    }),

  staffConfirmRedemption: (
    payload: {
      reservationCode?: string;
      reservationId?: string;
      totalReais: number;
      cupomFiscal: string;
    },
    idempotencyKey?: string
  ) =>
    requestSafe<{
      ok: true;
      reservation: Reservation;
      pointsEarned: number;
      db: AppDatabase;
    }>(API_ENDPOINTS.staffRedemptionsConfirm, {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('staff-confirm'),
    }),

  staffDirectRedemption: (
    payload: {
      memberId: string;
      pointsToUse: number;
      totalReais: number;
      cupomFiscal: string;
    },
    idempotencyKey?: string
  ) =>
    requestSafe<{
      ok: true;
      sale: SaleRecord;
      discountReais: number;
      db: AppDatabase;
    }>(API_ENDPOINTS.staffRedemptionsDirect, {
      method: 'POST',
      body: payload,
      idempotencyKey: idempotencyKey || generateIdempotencyKey('staff-direct'),
    }),

  staffConfirmBirthdayGift: (memberId: string, idempotencyKey?: string) =>
    requestSafe<{ ok: true; db: AppDatabase }>(
      API_ENDPOINTS.staffBirthdayGiftConfirm,
      {
        method: 'POST',
        body: { memberId },
        idempotencyKey: idempotencyKey || generateIdempotencyKey('staff-bday'),
      }
    ),

  staffReverseSale: (saleIdOrCupom: string, reason: string) =>
    requestSafe<{
      ok: true;
      sale: SaleRecord;
      newDebt?: number;
      db: AppDatabase;
    }>(API_ENDPOINTS.staffSalesReverse(saleIdOrCupom), {
      method: 'POST',
      body: { reason },
    }),

  // ---- Painel Administrativo ----
  adminUpdateRules: (rules: ProgramRules) =>
    requestSafe<{ ok: true; programRules: ProgramRules; db: AppDatabase }>(
      API_ENDPOINTS.adminRules,
      { method: 'PUT', body: rules }
    ),

  adminUpdateStore: (store: StoreInfo) =>
    requestSafe<{ ok: true; store: StoreInfo; db: AppDatabase }>(
      API_ENDPOINTS.adminStore,
      { method: 'PUT', body: store }
    ),

  adminAdjustCustomerPoints: (
    memberId: string,
    delta: number,
    reason: string
  ) =>
    requestSafe<{ ok: true; db: AppDatabase }>(
      API_ENDPOINTS.adminCustomerAdjust(memberId),
      {
        method: 'POST',
        body: { delta, reason },
      }
    ),

  adminCreateStaff: (payload: {
    nome: string;
    login: string;
    senha: string;
    role: StaffRole;
  }) =>
    requestSafe<{ ok: true; staff: StaffUser[]; db: AppDatabase }>(
      API_ENDPOINTS.adminStaff,
      { method: 'POST', body: payload }
    ),

  adminToggleStaff: (staffId: string) =>
    requestSafe<{ ok: true; staff: StaffUser[]; db: AppDatabase }>(
      API_ENDPOINTS.adminStaffToggle(staffId),
      { method: 'PATCH' }
    ),

  adminResetStaffPassword: (staffId: string, newPassword: string) =>
    requestSafe<{ ok: true; db: AppDatabase }>(
      API_ENDPOINTS.adminStaffResetPassword(staffId),
      { method: 'POST', body: { newPassword } }
    ),

  adminCreateCampaign: (payload: {
    titulo: string;
    descricao: string;
    multiplicadorOuBonus: string;
    inicioIso: string;
    fimIso: string;
  }) =>
    requestSafe<{ ok: true; campaigns: CampaignItem[]; db: AppDatabase }>(
      API_ENDPOINTS.adminCampaigns,
      { method: 'POST', body: payload }
    ),

  adminToggleCampaign: (campaignId: string) =>
    requestSafe<{ ok: true; campaigns: CampaignItem[]; db: AppDatabase }>(
      API_ENDPOINTS.adminCampaignToggle(campaignId),
      { method: 'PATCH' }
    ),

  adminCreatePosKey: (nomeCaixa: string) =>
    requestSafe<{
      ok: true;
      rawKeyOnce: string;
      keyItem?: PosApiKey;
      db: AppDatabase;
    }>(API_ENDPOINTS.adminPosKeys, {
      method: 'POST',
      body: { nomeCaixa },
    }),

  adminRotatePosKey: (keyId: string) =>
    requestSafe<{
      ok: true;
      rawKeyOnce: string;
      keyItem?: PosApiKey;
      db: AppDatabase;
    }>(API_ENDPOINTS.adminPosKeyRotate(keyId), { method: 'POST' }),

  adminRevokePosKey: (keyId: string) =>
    requestSafe<{ ok: true; db: AppDatabase }>(
      API_ENDPOINTS.adminPosKeyRevoke(keyId),
      { method: 'POST' }
    ),

  adminGetAuditLogs: (params?: { action?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.action) qs.set('action', params.action);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestSafe<{ ok: true; auditLogs: AuditLogEntry[] }>(
      `${API_ENDPOINTS.adminAuditLogs}${suffix}`
    );
  },

  adminGetDatabaseStatus: () =>
    requestSafe<DatabaseHealthStatus>('/api/v1/admin/database/status'),

  adminRunHousekeepingJobs: () =>
    requestSafe<{ ok: true; summary: Record<string, unknown> }>(
      '/api/v1/admin/jobs/run',
      { method: 'POST' }
    ),

  adminDownloadReportCsv: async (
    reportType: 'clientes' | 'vendas' | 'auditoria'
  ): Promise<ApiActionResult<{ csv: string }>> => {
    try {
      const response = await fetchWithAuthRetry(
        API_ENDPOINTS.adminExportCsv(reportType),
        { method: 'GET', accept: 'text/csv' }
      );
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        return {
          ok: false,
          status: response.status,
          error: errBody.error || `Erro HTTP ${response.status}`,
        };
      }
      const csv = await response.text();
      return { ok: true, status: response.status, data: { csv } };
    } catch (error) {
      return {
        ok: false,
        status: 0,
        error:
          error instanceof Error ? error.message : 'Erro ao baixar relatório CSV.',
      };
    }
  },
};
