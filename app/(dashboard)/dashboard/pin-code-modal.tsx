"use client";

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import DashboardModal from "./dashboard-modal";
import styles from "./dashboard.module.css";

export type PinCodeField = {
  key: string;
  label: string;
  kind?: "pin" | "code" | "text";
};

export default function PinCodeModal({
  title,
  description,
  fields,
  busy = false,
  onClose,
  onSubmit,
  toast,
}: {
  title: string;
  description?: string;
  fields: PinCodeField[];
  busy?: boolean;
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => void | Promise<void>;
  toast?: string;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const pinInputs = useRef<Record<string, Array<HTMLInputElement | null>>>({});

  useEffect(() => {
    setValues({});
    setError("");
  }, [title]);

  function updatePin(field: string, index: number, value: string, length: number) {
    const digits = value.replace(/\D/g, "").slice(0, length);
    setValues((current) => {
      const previous = current[field] ?? "";
      const nextDigits = previous.padEnd(length, "").split("");
      for (let offset = 0; offset < digits.length; offset += 1) {
        nextDigits[index + offset] = digits[offset];
      }
      if (!digits) nextDigits[index] = "";
      return { ...current, [field]: nextDigits.join("").slice(0, length) };
    });
    pinInputs.current[field]?.[Math.min(index + Math.max(digits.length, 1), length - 1)]?.focus();
  }

  function pastePin(field: string, event: ClipboardEvent<HTMLInputElement>, length: number) {
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!digits) return;
    event.preventDefault();
    setValues((current) => ({ ...current, [field]: digits }));
    pinInputs.current[field]?.[Math.min(digits.length, length - 1)]?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    for (const field of fields) {
      if (field.kind === "code") {
        if (!/^\d{6}$/.test(values[field.key] ?? "")) {
          setError(`${field.label} must be exactly six digits.`);
          return;
        }
      } else if (field.kind === "pin" || field.kind === undefined) {
        if (!/^\d{4}$/.test(values[field.key] ?? "")) {
          setError(`${field.label} must be exactly four digits.`);
          return;
        }
      } else if (!(values[field.key] ?? "").trim()) {
        setError(`${field.label} is required.`);
        return;
      }
    }
    setError("");
    await onSubmit(values);
  }

  return (
    <DashboardModal onClose={onClose} title={title}>
      <form className={styles.modalForm} onSubmit={(event) => void submit(event)}>
        {toast && (
          <p className={styles.modalToast} role="alert">
            {toast}
          </p>
        )}
        {description && <p className={styles.modalCopy}>{description}</p>}
        {fields.map((field) => {
          const isPin = field.kind !== "text";
          const length = field.kind === "code" ? 6 : 4;
          return (
            <fieldset className={styles.pinCodeFieldset} key={field.key}>
              <legend>{field.label}</legend>
              {isPin ? (
                <div className={styles.pinCodeInputs}>
                  {Array.from({ length }, (_, index) => (
                    <input
                      aria-label={`${field.label} digit ${index + 1}`}
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      inputMode="numeric"
                      key={index}
                      maxLength={1}
                      onChange={(event) =>
                        updatePin(field.key, index, event.currentTarget.value, length)
                      }
                      onPaste={(event) => pastePin(field.key, event, length)}
                      pattern="[0-9]"
                      ref={(element) => {
                        pinInputs.current[field.key] ??= [];
                        pinInputs.current[field.key][index] = element;
                      }}
                      type="password"
                      value={(values[field.key] ?? "")[index] ?? ""}
                    />
                  ))}
                </div>
              ) : (
                <input
                  autoComplete="off"
                  className={styles.pinTextInput}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      [field.key]: event.currentTarget.value,
                    }))
                  }
                  type="password"
                  value={values[field.key] ?? ""}
                />
              )}
            </fieldset>
          );
        })}
        {error && <p className={styles.alert} role="alert">{error}</p>}
        <div className={styles.modalActions}>
          <button className={styles.buttonSecondary} onClick={onClose} type="button">
            Cancel
          </button>
          <button className={styles.buttonPrimary} disabled={busy} type="submit">
            {busy ? "Processing..." : "Continue"}
          </button>
        </div>
      </form>
    </DashboardModal>
  );
}
