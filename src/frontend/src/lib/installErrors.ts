// Windows Installer'ın sık görülen çıkış kodları
const HINTS: Record<string, string> = {
  '1602': 'Kurulum bilgisayarda iptal edilmiş.',
  '1603': 'Kurulum tamamlanamadı. Çoğunlukla yetki eksikliğinden olur; bilgisayarda program kurma hizmetinin kurulu olduğunu kontrol edin.',
  '1618': 'Bilgisayarda başka bir kurulum sürüyor. Bitince yeniden deneyin.',
  '1619': 'Kurulum dosyası açılamadı. Paketi yeniden yükleyin.',
  '1625': 'Bilgisayardaki sistem ilkesi bu kuruluma izin vermiyor.',
  '1633': 'Paket bu bilgisayarın işlemci türüyle uyumlu değil.',
  '1638': 'Programın başka bir sürümü zaten kurulu.',
};

/** Hata mesajındaki koda karşılık gelen öneri; bilinmeyen kodda null. */
export const installHint = (text: string): string | null => {
  const code = /\((\d{4})\)/.exec(text)?.[1];
  return (code && HINTS[code]) || null;
};
