import { useEffect, useRef, useState } from "react";
import { CHAT_EXAMPLES } from "../engine/chat/chat";
import { useGame } from "../state/store";

/** Orders by text. A bar at the bottom of the screen: type an order, press Enter. T or / puts the cursor in it. Everything it does can also be done with the mouse. */
export function Chat() {
  const log = useGame(s => s.chatLog), open = useGame(s => s.chatOpen), undo = useGame(s => s.chatUndo), [text, setText] = useState(""), [recall, setRecall] = useState(-1);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [log, open]);
  const st = useGame.getState(), mine = log.filter(l => l.from === "you").map(l => l.text);
  const send = () => { const t = text.trim(); if (!t) return; setText(""); setRecall(-1); st.chat(t); };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); send(); }
    else if (e.key === "Escape") { e.preventDefault(); st.setChatOpen(false); input.current?.blur(); }
    else if (e.key === "ArrowUp" && mine.length) { e.preventDefault(); const i = recall < 0 ? mine.length - 1 : Math.max(0, recall - 1); setRecall(i); setText(mine[i]); }
    else if (e.key === "ArrowDown" && recall >= 0) { e.preventDefault(); const i = recall + 1; if (i >= mine.length) { setRecall(-1); setText(""); } else { setRecall(i); setText(mine[i]); } }
  };
  return (
    <section className={"chat" + (open ? " open" : "")} aria-label="Orders by text">
      {open && <div className="chat-log" ref={list} role="log" aria-live="polite">
        {log.length === 0 && <div className="chat-hint"><p>Type an order instead of clicking. For example:</p><ul>{CHAT_EXAMPLES.slice(0, 7).map(e => <li key={e}><button className="link" onClick={() => { setText(e); input.current?.focus(); }}>{e}</button></li>)}</ul></div>}
        {log.map((l, i) => <p key={i} className={"chat-line from-" + l.from + (l.bad ? " bad" : "")}>{l.from === "you" ? <b>You: </b> : null}{l.text}</p>)}
      </div>}
      <div className="chat-bar">
        <input ref={input} value={text} onChange={e => setText(e.target.value)} onKeyDown={key} onFocus={() => st.setChatOpen(true)} placeholder="Type an order, e.g. “send 5 ships to attack Xanve”  (T)" aria-label="Type an order" spellCheck={false} autoComplete="off" />
        <button className="btn" onClick={send} disabled={!text.trim()}>Send</button>
        {undo && <button className="btn" onClick={() => st.chat("cancel that")} title={`Take back “${undo.text}”`}>Cancel last</button>}
        {open && <button className="btn" onClick={() => { st.setChatOpen(false); input.current?.blur(); }} aria-label="Hide the order log">Hide</button>}
      </div>
    </section>
  );
}
