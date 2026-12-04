import type { StaffRole } from './types';

export type UserRole = 'cliente' | StaffRole;

export type PermissionAction =
  | 'ver_carteira'
  | 'usar_pontos'
  | 'modo_atendente'
  | 'lancar_compra'
  | 'resgatar_pontos_caixa'
  | 'confirmar_brinde'
  | 'estornar_venda'
  | 'painel_admin'
  | 'alterar_regras'
  | 'ajustar_saldo_manual'
  | 'gerenciar_equipe'
  | 'gerenciar_campanhas'
  | 'gerenciar_chaves_pdv'
  | 'editar_loja'
  | 'exportar_relatorios';

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<PermissionAction>> = {
  cliente: new Set<PermissionAction>([
    'ver_carteira',
    'usar_pontos',
  ]),
  atendente: new Set<PermissionAction>([
    'modo_atendente',
    'lancar_compra',
    'resgatar_pontos_caixa',
    'confirmar_brinde',
    'estornar_venda',
  ]),
  gerente: new Set<PermissionAction>([
    'modo_atendente',
    'lancar_compra',
    'resgatar_pontos_caixa',
    'confirmar_brinde',
    'estornar_venda',
    'painel_admin',
    'ajustar_saldo_manual',
    'gerenciar_equipe',
    'gerenciar_campanhas',
    'editar_loja',
    'exportar_relatorios',
  ]),
  admin: new Set<PermissionAction>([
    'ver_carteira',
    'usar_pontos',
    'modo_atendente',
    'lancar_compra',
    'resgatar_pontos_caixa',
    'confirmar_brinde',
    'estornar_venda',
    'painel_admin',
    'alterar_regras',
    'ajustar_saldo_manual',
    'gerenciar_equipe',
    'gerenciar_campanhas',
    'gerenciar_chaves_pdv',
    'editar_loja',
    'exportar_relatorios',
  ]),
};

/**
 * Verifica se o papel informado possui permissão para executar a ação.
 */
export function can(role: UserRole | null | undefined, acao: PermissionAction): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(acao) ?? false;
}
