import { MAX_SIGNATURE_CHARS, pointsToPath, type Signature } from '@app-fiere/shared';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { formatDateTime } from '../lib/format';
import { colors, radius, space } from '../lib/theme';
import { Button } from './ui';

const HEIGHT = 170;

type Point = { x: number; y: number };

/** Firma con il dito (o con il mouse sul web). */
export function SignaturePad({ value, onChange, onDrawing }: {
  value?: Signature;
  onChange: (s: Signature | undefined) => void;
  /** true mentre il dito è sul riquadro: serve a bloccare lo scorrimento della pagina. */
  onDrawing?: (drawing: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState<Point[]>([]);
  const points = useRef<Point[]>([]);
  // Riferimenti aggiornati per i gestori del PanResponder, creati una volta sola.
  const latest = useRef({ value, onChange, onDrawing, width });
  latest.current = { value, onChange, onDrawing, width };

  const responder = useMemo(() => {
    const at = (e: GestureResponderEvent): Point => ({ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY });
    const finish = () => {
      const pts = points.current;
      points.current = [];
      setCurrent([]);
      latest.current.onDrawing?.(false);
      if (pts.length === 0) return;
      // Un tocco senza movimento diventa un puntino.
      const d = pointsToPath(pts.length === 1 ? [pts[0], { x: pts[0].x + 1, y: pts[0].y + 1 }] : pts);
      const prev = latest.current.value?.paths ?? [];
      const size = prev.reduce((n, p) => n + p.length, 0) + d.length;
      if (size > MAX_SIGNATURE_CHARS) return;
      latest.current.onChange({
        paths: [...prev, d],
        width: Math.round(latest.current.width),
        height: HEIGHT,
        signedAt: new Date().toISOString(),
      });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        latest.current.onDrawing?.(true);
        // Firma fatta su un riquadro di altra larghezza (altro dispositivo): si ricomincia da capo.
        const v = latest.current.value;
        if (v && v.width !== Math.round(latest.current.width)) {
          latest.current.value = undefined;
          latest.current.onChange(undefined);
        }
        points.current = [at(e)];
        setCurrent(points.current);
      },
      onPanResponderMove: (e) => {
        const p = at(e);
        const last = points.current[points.current.length - 1];
        if (last && Math.abs(p.x - last.x) + Math.abs(p.y - last.y) < 2) return;
        if (p.x < 0 || p.y < 0 || p.x > latest.current.width || p.y > HEIGHT) return;
        points.current = [...points.current, p];
        setCurrent(points.current);
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  // Una firma disegnata su un riquadro di larghezza diversa (altro telefono) si ridimensiona in proporzione.
  const viewBox = value ? `0 0 ${value.width} ${value.height}` : `0 0 ${Math.max(1, width)} ${HEIGHT}`;
  const live = current.length > 0 ? pointsToPath(current) : '';

  return (
    <View style={{ gap: space.sm }}>
      <Text style={s.label}>{t('form.signature')}</Text>
      <View
        style={s.pad}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityLabel={t('form.signature')}
      >
        {width > 0 ? (
          <Svg width={width} height={HEIGHT} viewBox={value ? viewBox : undefined} preserveAspectRatio="xMidYMid meet" pointerEvents="none">
            <G fill="none" stroke={colors.text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              {value?.paths.map((d, i) => <Path key={i} d={d} />)}
              {live ? <Path d={live} /> : null}
            </G>
          </Svg>
        ) : null}
        {!value && current.length === 0 ? <Text style={s.placeholder} pointerEvents="none">{t('form.signatureHint')}</Text> : null}
        <View style={s.line} pointerEvents="none" />
        {/* Livello trasparente che riceve il dito: le coordinate sono sempre relative al riquadro. */}
        <View style={[StyleSheet.absoluteFill, s.touch]} {...responder.panHandlers} />
      </View>
      <View style={s.footer}>
        <Text style={s.meta}>{value ? t('form.signedOn', { date: formatDateTime(value.signedAt, i18n.language) }) : ''}</Text>
        {value ? <Button title={t('form.signatureClear')} variant="ghost" onPress={() => onChange(undefined)} /> : null}
      </View>
    </View>
  );
}

/** Firma in sola lettura (pannello admin). */
export function SignatureView({ value }: { value: Signature }) {
  const [width, setWidth] = useState(0);
  return (
    <View style={[s.pad, { height: undefined, aspectRatio: value.width / value.height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Svg width={width} height={(width * value.height) / value.width} viewBox={`0 0 ${value.width} ${value.height}`}>
          <G fill="none" stroke={colors.text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            {value.paths.map((d, i) => <Path key={i} d={d} />)}
          </G>
        </Svg>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '600', color: colors.muted },
  pad: { height: HEIGHT, borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed', borderRadius: radius.md, backgroundColor: '#fff', overflow: 'hidden' },
  touch: { cursor: 'crosshair', touchAction: 'none' } as any,
  placeholder: { position: 'absolute', top: 12, left: 12, right: 12, color: colors.muted, fontSize: 14 },
  line: { position: 'absolute', left: 24, right: 24, bottom: 36, height: 1, backgroundColor: colors.border },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
  meta: { fontSize: 13, color: colors.muted, flex: 1 },
});
