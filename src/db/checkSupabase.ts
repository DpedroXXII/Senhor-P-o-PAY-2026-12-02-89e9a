import 'dotenv/config';
import { getDatabaseProviderInfo, testDatabaseConnection } from './index.ts';
import { ensureSeededInPostgres } from './repository.ts';
import { isSupabaseStorageConfigured } from '../services/supabaseStorage.ts';

async function main() {
  const info = getDatabaseProviderInfo();
  console.log('--- Verificação de Banco de Dados (Senhor Pão PAY) ---');
  console.log('Provedor detectado:', info.provider);
  console.log('SSL ativo:', info.sslEnabled);
  console.log('Supabase Storage:', isSupabaseStorageConfigured() ? 'configurado' : 'não configurado (opcional)');

  if (info.provider === 'local_pglite') {
    console.log(
      'Aviso: DATABASE_URL ainda não está preenchida no .env; rodando no PGlite local (data/pglite).'
    );
  }

  const conn = await testDatabaseConnection();
  if (!conn.ok) {
    console.error('Erro ao conectar no banco:', conn.error);
    process.exit(1);
  }

  await ensureSeededInPostgres();
  console.log('Schema verificado/criado e seed inicial aplicado com sucesso!');
  process.exit(0);
}

main().catch((err) => {
  console.error('Falha na verificação do banco:', err);
  process.exit(1);
});
