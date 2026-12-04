export function isSupabaseStorageConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

/**
 * Faz upload de foto de perfil (data URL base64) para o Supabase Storage quando configurado.
 * Retorna a URL pública do objeto salvo no bucket `avatars` (ou fallback para null se não configurado).
 */
export async function uploadAvatarToSupabaseStorage(
  accountId: string,
  dataUrl: string
): Promise<{ uploaded: boolean; publicUrl?: string; error?: string }> {
  const baseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = (process.env.SUPABASE_AVATARS_BUCKET || 'avatars').trim();

  if (!baseUrl || !serviceKey) {
    return { uploaded: false };
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!match) {
    return { uploaded: false, error: 'Formato de imagem inválido.' };
  }

  const mimeType = match[1].toLowerCase();
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  const objectPath = `${accountId}/avatar-${Date.now()}.${ext}`;

  try {
    const uploadRes = await fetch(
      `${baseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': mimeType,
          'x-upsert': 'true',
        },
        body: buffer,
      }
    );

    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      return {
        uploaded: false,
        error: `Supabase Storage HTTP ${uploadRes.status}: ${errText}`,
      };
    }

    const publicUrl = `${baseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
    return { uploaded: true, publicUrl };
  } catch (err) {
    return {
      uploaded: false,
      error: err instanceof Error ? err.message : 'Falha no upload para Supabase Storage.',
    };
  }
}
