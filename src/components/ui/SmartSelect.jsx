"use client";

/*
 * SmartSelect: drop-in replacement for a native <select>.
 * Same props (value, onChange, name, id, required, disabled, className, aria-*) and the same
 * <option> children, including mapped lists. onChange receives a native-like event
 * ({ target: { value, name, id } }), so existing handlers keep working unchanged.
 *
 * Short lists stay a native <select> (searching 4 options helps no one); lists of
 * `threshold` options or more become the searchable Combobox. Force either way with `searchable`.
 */

import { Children, isValidElement, useMemo } from "react";
import Combobox from "./Combobox";

const textOf = (node) => {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf(node.props.children);
  return "";
};

// Flattens fragments / arrays and reads every <option>.
const readOptions = (children) => {
  const out = [];
  const walk = (nodes) =>
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return;
      if (child.type === "option") {
        const label = textOf(child.props.children).trim();
        out.push({ key: String(child.props.value ?? label), label, disabled: !!child.props.disabled });
      } else if (child.props?.children) {
        walk(child.props.children); // Fragment or wrapper
      }
    });
  walk(children);
  return out;
};

export default function SmartSelect({
  value,
  defaultValue,
  onChange,
  children,
  className = "",
  name,
  id,
  required,
  disabled,
  searchable,
  threshold = 8,
  placeholder,
  ...rest
}) {
  const items = useMemo(() => readOptions(children), [children]);
  const useSearch = searchable ?? items.length >= threshold;

  if (!useSearch || value === undefined) {
    // Native for short or uncontrolled lists.
    return (
      <select value={value} defaultValue={defaultValue} onChange={onChange} className={className} name={name} id={id} required={required} disabled={disabled} {...rest}>
        {children}
      </select>
    );
  }

  const key = value === null ? "" : String(value);
  const emptyItem = items.find((it) => it.key === "");
  // "Select …" style prompts are a placeholder, not a choice; "All branches" style options stay choosable.
  const isPrompt = emptyItem && /^(select|choose|pick|--)\b|[.…]$/i.test(emptyItem.label.trim());
  const listItems = isPrompt ? items.filter((it) => it !== emptyItem) : items;
  const fire = (v) => {
    const target = { value: v, name, id, type: "select-one" };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {}, persist() {} });
  };

  return (
    <Combobox
      items={listItems}
      selectedKey={key}
      onSelect={(it) => fire(it ? it.key : "")}
      clearable={!!emptyItem && key !== ""}
      placeholder={emptyItem?.label || placeholder || "Select…"}
      className={className}
      name={name}
      id={id}
      required={required}
      disabled={disabled}
      invalid={rest["aria-invalid"] === true || rest["aria-invalid"] === "true"}
      {...Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith("aria-") && k !== "aria-invalid"))}
    />
  );
}
