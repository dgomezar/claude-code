import { isValidIsoDate, todayIso } from '@app-fiere/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate } from '../lib/format';
import { colors, radius, space } from '../lib/theme';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** Campo data: mostra la data in formato locale e apre un calendario. Valore salvato: AAAA-MM-GG. */
export function DateField({ label, value, onChange, error }: {
  label: string;
  value: string | null | undefined;
  onChange: (v: string) => void;
  error?: string;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const valid = typeof value === 'string' && isValidIsoDate(value);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        style={[s.input, error && { borderColor: colors.danger }]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Text style={[s.value, !valid && { color: colors.muted }]}>{valid ? formatDate(value!, i18n.language) : t('common.select')}</Text>
        <Text style={s.icon}>📅</Text>
      </Pressable>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {open ? (
        <CalendarModal
          value={valid ? value! : todayIso()}
          onPick={(v) => { onChange(v); setOpen(false); }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </View>
  );
}

function CalendarModal({ value, onPick, onClose }: { value: string; onPick: (v: string) => void; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [y0, m0] = value.split('-').map(Number);
  const [view, setView] = useState({ y: y0, m: m0 - 1 });
  const today = todayIso();

  const monthTitle = useMemo(() => {
    const txt = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(new Date(view.y, view.m, 15));
    return txt.charAt(0).toUpperCase() + txt.slice(1);
  }, [view, lang]);

  // Settimana da lunedì; nomi brevi dei giorni nella lingua dell'app.
  const weekdays = useMemo(() => {
    const f = new Intl.DateTimeFormat(lang, { weekday: 'narrow' });
    return Array.from({ length: 7 }, (_, i) => f.format(new Date(2024, 0, 1 + i))); // 1/1/2024 era lunedì
  }, [lang]);

  const cells = useMemo(() => {
    const first = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
    const days = new Date(view.y, view.m + 1, 0).getDate();
    const out: (number | null)[] = Array(first).fill(null);
    for (let d = 1; d <= days; d++) out.push(d);
    while (out.length % 7) out.push(null);
    return out;
  }, [view]);

  const move = (delta: number) => setView(({ y, m }) => {
    const d = new Date(y, m + delta, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}} accessibilityRole="none">
          <View style={s.nav}>
            <Pressable onPress={() => move(-1)} hitSlop={12} style={s.navBtn} accessibilityLabel="‹"><Text style={s.navText}>‹</Text></Pressable>
            <Text style={s.month}>{monthTitle}</Text>
            <Pressable onPress={() => move(1)} hitSlop={12} style={s.navBtn} accessibilityLabel="›"><Text style={s.navText}>›</Text></Pressable>
          </View>
          <View style={s.grid}>
            {weekdays.map((w, i) => <Text key={`w${i}`} style={[s.cell, s.weekday]}>{w}</Text>)}
            {cells.map((d, i) => {
              if (!d) return <View key={`e${i}`} style={s.cell} />;
              const v = iso(view.y, view.m, d);
              const selected = v === value;
              const isToday = v === today;
              return (
                <Pressable key={v} style={s.cell} onPress={() => onPick(v)} accessibilityLabel={formatDate(v, lang)}>
                  <View style={[s.day, isToday && s.today, selected && s.selected]}>
                    <Text style={[s.dayText, selected && s.selectedText]}>{d}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={s.footer}>
            <Pressable onPress={onClose} hitSlop={8}><Text style={s.footerBtn}>{t('common.cancel')}</Text></Pressable>
            <Pressable onPress={() => onPick(today)} hitSlop={8}><Text style={[s.footerBtn, { fontWeight: '700' }]}>{t('common.today')}</Text></Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  input: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
    backgroundColor: colors.card, paddingHorizontal: 12, minHeight: 48, gap: space.sm,
  },
  value: { flex: 1, fontSize: 16, color: colors.text },
  icon: { fontSize: 18 },
  error: { color: colors.danger, fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, width: '100%', maxWidth: 360, gap: space.md },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 28, color: colors.primary, fontWeight: '600' },
  month: { fontSize: 17, fontWeight: '700', color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontSize: 13, color: colors.muted, fontWeight: '600', textAlign: 'center', lineHeight: 44 },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 16, color: colors.text },
  today: { borderWidth: 1.5, borderColor: colors.primary },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  selectedText: { color: '#fff', fontWeight: '700' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.sm },
  footerBtn: { fontSize: 16, color: colors.primary, paddingVertical: 6 },
});
