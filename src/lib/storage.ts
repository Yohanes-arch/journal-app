import { supabase } from './supabase'

export const ENTRY_ATTACHMENTS_BUCKET = 'entry-attachments'

function extensionForFile(file: File) {
  const fromName = file.name.split('.').pop()?.toLowerCase()

  if (fromName && /^[a-z0-9]+$/.test(fromName)) {
    return fromName
  }

  return file.type.split('/').pop() || 'png'
}

export async function uploadEntryImage(
  userId: string,
  entryId: string,
  file: File,
) {
  const extension = extensionForFile(file)
  const path = `${userId}/${entryId}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage
    .from(ENTRY_ATTACHMENTS_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type || undefined,
      upsert: false,
    })

  if (error) {
    throw error
  }

  return path
}

export async function createSignedImageUrl(path: string) {
  const { data, error } = await supabase.storage
    .from(ENTRY_ATTACHMENTS_BUCKET)
    .createSignedUrl(path, 60 * 60)

  if (error) {
    throw error
  }

  return data.signedUrl
}
