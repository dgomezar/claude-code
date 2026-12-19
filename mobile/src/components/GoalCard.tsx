import { rank, todayIso, type LocalContact, type Progress } from '@app-fiere/shared';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../lib/theme';

/** Schede di oggi, obiettivo giornaliero e posizione rispetto agli altri commerciali. */
export function GoalCard({ contacts, progress }: { contacts: LocalContact[]; progress: Progress | null }) {
  const { t } = useTranslation();
  const today = todayIso();
  // Conteggio del telefono: include anche le schede non ancora inviate al server.
  const mine = contacts.filter((c) => !c.deleted && c.values.date === today).length;
  const goal = progress?.goal ?? 0;
  const r = rank(mine, progress?.others ?? [], goal);
  const pct = goal > 0 ? Math.min(100, (mine / goal) * 100) : 0;

  return (
    <View style={s.card} accessible accessibilityLabel={`${t('goal.today')}: ${mine}${goal ? ` / ${goal}` : ''}. ${t('goal.position', { position: r.position, total: r.participants })}`}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{t('goal.today')}</Text>
          <Text style={s.big}>
            {mine}
            {goal > 0 ? <Text style={s.of}> / {goal}</Text> : null}
            <Text style={s.unit}> {t('goal.contacts', { count: goal > 0 ? goal : mine })}</Text>
          </Text>
        </View>
        {progress ? (
          <View style={s.rank}>
            <Text style={s.label}>{t('goal.ranking')}</Text>
            <Text style={s.rankValue}>{t('goal.position', { position: r.position, total: r.participants })}</Text>
          </View>
        ) : null}
      </View>
      {goal > 0 ? (
        <>
          <View style={s.track}>
            {pct > 0 ? <View style={[s.bar, { width: `${Math.max(3, pct)}%` }, r.reached && { backgroundColor: colors.success }]} /> : null}
          </View>
          <Text style={[s.note, r.reached && { color: colors.success, fontWeight: '700' }]}>
            {r.reached ? t('goal.reached') : t('goal.remaining', { count: r.remaining })}
          </Text>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.md, gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  big: { fontSize: 28, fontWeight: '800', color: colors.text, fontVariant: ['tabular-nums'] },
  of: { fontSize: 20, fontWeight: '700', color: colors.muted },
  unit: { fontSize: 14, fontWeight: '600', color: colors.muted },
  rank: { alignItems: 'flex-end' },
  rankValue: { fontSize: 20, fontWeight: '800', color: colors.text },
  track: { height: 10, borderRadius: 5, backgroundColor: '#ECEEF2', overflow: 'hidden' },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.info },
  note: { fontSize: 14, color: colors.muted },
});
