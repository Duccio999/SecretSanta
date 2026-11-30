import {
  Apple,
  Asterisk,
  Bird,
  CandyCane,
  Gift,
  Snowflake,
  Star,
  TreePine,
} from "lucide-react";

const ornaments = [
  { value: "🎄", name: "Abete", Icon: TreePine, color: "fir" },
  { value: "🦊", name: "Bosco", Icon: Bird, color: "wine" },
  { value: "⭐", name: "Stella", Icon: Star, color: "gold" },
  { value: "🧣", name: "Caramella", Icon: CandyCane, color: "wine" },
  { value: "🍊", name: "Frutta d’inverno", Icon: Apple, color: "gold" },
  { value: "🎁", name: "Regalo", Icon: Gift, color: "wine" },
  { value: "☃️", name: "Neve", Icon: Snowflake, color: "fir" },
  { value: "🦌", name: "Ghirlanda", Icon: Asterisk, color: "fir" },
];

export function Ornament({
  value,
  photo,
  name,
}: {
  value: string;
  photo?: string;
  name: string;
}) {
  const { Icon, color } =
    ornaments.find((item) => item.value === value) ?? ornaments[0];
  return (
    <span className={`ornament ornament--${color}`} aria-hidden>
      {photo ? (
        <img src={photo} alt="" loading="lazy" />
      ) : value ? (
        <Icon size={29} strokeWidth={1.5} />
      ) : (
        name.trim()[0]?.toUpperCase()
      )}
    </span>
  );
}

export function OrnamentPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="ornament-picker">
      <legend>Scegli un avatar</legend>
      {ornaments.map(({ value: option, name, Icon, color }) => (
        <label key={option} className={`ornament-choice ornament--${color}`}>
          <input
            type="radio"
            value={option}
            name="avatar"
            checked={value === option}
            onChange={() => onChange(option)}
            aria-label={name}
          />
          <Icon size={23} strokeWidth={1.5} aria-hidden />
        </label>
      ))}
    </fieldset>
  );
}
