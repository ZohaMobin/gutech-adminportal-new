import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { formMessageOf } from "../../utils/apiMessage";

// The low-attendance rows for one address. `url` is null until it is known what to ask for.
const useLowAttendance = (url) => {
  const [state, setState] = useState({ url: null, rows: [], term: null, loading: false, error: null });
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;     // an answer for an earlier term must not replace a later one
    if (!url) { setState({ url, rows: [], term: null, loading: false, error: null }); return; }
    setState((s) => ({ ...(s.url === url ? s : { rows: [], term: null }), url, loading: true, error: null }));
    try {
      const { data } = await axios.get(url);
      if (mine === latest.current) setState({ url, rows: Array.isArray(data?.rows) ? data.rows : [], term: data?.term || null, loading: false, error: null });
    } catch (error) {
      if (mine === latest.current) setState({ url, rows: [], term: null, loading: false, error: formMessageOf(error, "Couldn't load the low attendance list.") });
    }
  }, [url]);

  useEffect(() => { load(); }, [load]);
  // Until the answer for this address is in, it is loading: never an empty finished list, or another term's rows.
  if (url !== state.url) return { rows: [], term: null, loading: Boolean(url), error: null, reload: load };
  return { ...state, reload: load };
};

export default useLowAttendance;
