import { getChannelMetadata } from "../hud/hud-model";

type ChannelSlotPickerProps = {
  index: number;
  value: string;
  channels: string[];
  disabled?: boolean;
  onChange: (value: string) => void;
};

export function ChannelSlotPicker({ index, value, channels, disabled, onChange }: ChannelSlotPickerProps) {
  return (
    <label className="field">
      <span>数据槽 {index + 1}</span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {channels.map((channel) => {
          const metadata = getChannelMetadata(channel);
          return (
            <option key={channel} value={channel}>
              {metadata.label} / {channel}
            </option>
          );
        })}
      </select>
    </label>
  );
}
