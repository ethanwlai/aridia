import { useEffect, useState } from 'react';
import { useSettings } from '../lib/settings';
import { loadForecast } from '../lib/weather';
import { onReconnect } from '../lib/network';

const EMPTY = {};

export default function useWeather() {
  const { weather: source, units } = useSettings();
  const [state, setState] = useState({ days: EMPTY, loading: false, failed: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!source) {
      setState({ days: EMPTY, loading: false, failed: false });
      return undefined;
    }
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, failed: false }));
    loadForecast(source).then(
      (days) => !cancelled && setState({ days, loading: false, failed: false }),
      () => !cancelled && setState({ days: EMPTY, loading: false, failed: true }),
    );
    return () => { cancelled = true; };
  }, [source, attempt]);

  useEffect(() => (source ? onReconnect(() => setAttempt((n) => n + 1)) : undefined), [source]);

  return { ...state, enabled: Boolean(source), units };
}
