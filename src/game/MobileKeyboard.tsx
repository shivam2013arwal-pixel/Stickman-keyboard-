"use client";
/* In-game QWERTY keyboard — the screenshot's glowing dark keyboard with the
   next expected key highlighted in orange. Works with touch (pointer events)
   and never opens the system keyboard. */

interface Props {
  /** next character the engine expects (highlighted), lowercase, "" = none */
  nextChar: string;
  onKey: (ch: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  highlightOn: boolean;
  onToggleHighlight: () => void;
  disabled?: boolean;
}

const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

export default function MobileKeyboard({
  nextChar, onKey, onBackspace, onEnter, highlightOn, onToggleHighlight, disabled,
}: Props) {
  const press = (fn: () => void) => (e: React.PointerEvent) => {
    e.preventDefault(); // no long-press repeat, no click-through
    if (!disabled) fn();
  };

  const keyClass = (ch: string) => {
    const hot = highlightOn && nextChar === ch;
    return [
      "kb-key",
      hot ? "kb-hot" : "",
      disabled ? "opacity-50" : "",
    ].join(" ");
  };

  return (
    <div className="kb-shell" aria-label="On-screen keyboard">
      <div className="kb-row">
        {"qwertyuiop".split("").map((ch) => (
          <button key={ch} type="button" className={keyClass(ch)} onPointerDown={press(() => onKey(ch))}>
            {ch.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="kb-row kb-row-mid">
        {"asdfghjkl".split("").map((ch) => (
          <button key={ch} type="button" className={keyClass(ch)} onPointerDown={press(() => onKey(ch))}>
            {ch.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="kb-row">
        <button
          type="button"
          className={`kb-key kb-wide ${disabled ? "opacity-50" : ""}`}
          onPointerDown={press(onToggleHighlight)}
          aria-label="Toggle next-key hint"
        >
          ⇧
        </button>
        {"zxcvbnm".split("").map((ch) => (
          <button key={ch} type="button" className={keyClass(ch)} onPointerDown={press(() => onKey(ch))}>
            {ch.toUpperCase()}
          </button>
        ))}
        <button
          type="button"
          className={`kb-key kb-wide ${disabled ? "opacity-50" : ""}`}
          onPointerDown={press(onBackspace)}
          aria-label="Backspace"
        >
          ⌫
        </button>
      </div>
      <div className="kb-row">
        <button
          type="button"
          className={`kb-key kb-globe ${highlightOn ? "kb-globe-on" : ""} ${disabled ? "opacity-50" : ""}`}
          onPointerDown={press(onToggleHighlight)}
          aria-label="Toggle next-key hint"
        >
          🌐
        </button>
        <button
          type="button"
          className={`kb-key kb-space ${highlightOn && nextChar === " " ? "kb-hot" : ""} ${disabled ? "opacity-50" : ""}`}
          onPointerDown={press(() => onKey(" "))}
        >
          SPACE
        </button>
        <button
          type="button"
          className={`kb-key kb-enter ${disabled ? "opacity-50" : ""}`}
          onPointerDown={press(onEnter)}
        >
          ⏎ ENTER
        </button>
      </div>
    </div>
  );
}
