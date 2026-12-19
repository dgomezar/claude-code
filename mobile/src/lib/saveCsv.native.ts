import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Salva il CSV in un file temporaneo e apre il menu di condivisione (mail, Teams, OneDrive…). */
export async function saveCsv(csv: string, filename: string): Promise<void> {
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(csv);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: filename, UTI: 'public.comma-separated-values-text' });
}
