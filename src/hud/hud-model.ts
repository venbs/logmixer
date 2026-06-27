export type ChannelMetadata = {
  name: string;
  label: string;
  unit?: string;
  format: (value: number) => string;
};

export const CHANNEL_ORDER = [
  "rf_vbat_v",
  "rf_ibat_a",
  "rf_headspeed_rpm",
  "rf_esc_consumption_mah",
  "rf_esc_temp_c",
  "rf_flag_arm",
  "rf_rc_roll_norm",
  "rf_rc_pitch_norm",
  "rf_rc_yaw_norm",
  "rf_rc_collective_norm",
  "rf_rc_throttle_norm",
  "rf_att_roll_norm",
  "rf_att_pitch_norm",
  "rf_att_yaw_norm",
  "rf_motor_1_pct",
  "rf_motor_2_pct"
];

export const CHANNEL_METADATA: Record<string, ChannelMetadata> = {
  rf_vbat_v: {
    name: "rf_vbat_v",
    label: "电压",
    unit: "V",
    format: (value) => `${value.toFixed(1)}V`
  },
  rf_ibat_a: {
    name: "rf_ibat_a",
    label: "电流",
    unit: "A",
    format: (value) => `${Math.round(value)} A`
  },
  rf_headspeed_rpm: {
    name: "rf_headspeed_rpm",
    label: "转速",
    format: (value) => `${Math.round(value)}`
  },
  rf_esc_consumption_mah: {
    name: "rf_esc_consumption_mah",
    label: "电量 mAh",
    unit: "mAh",
    format: (value) => `${Math.round(value)}`
  },
  rf_esc_temp_c: {
    name: "rf_esc_temp_c",
    label: "电调温度",
    unit: "C",
    format: (value) => `${Math.round(value)} C`
  },
  rf_flag_arm: {
    name: "rf_flag_arm",
    label: "ARM",
    format: (value) => (value >= 0.5 ? "ARM" : "SAFE")
  },
  rf_rc_roll_norm: {
    name: "rf_rc_roll_norm",
    label: "RC Roll",
    format: (value) => value.toFixed(2)
  },
  rf_rc_pitch_norm: {
    name: "rf_rc_pitch_norm",
    label: "RC Pitch",
    format: (value) => value.toFixed(2)
  },
  rf_rc_yaw_norm: {
    name: "rf_rc_yaw_norm",
    label: "RC Yaw",
    format: (value) => value.toFixed(2)
  },
  rf_rc_collective_norm: {
    name: "rf_rc_collective_norm",
    label: "Collective",
    format: (value) => value.toFixed(2)
  },
  rf_rc_throttle_norm: {
    name: "rf_rc_throttle_norm",
    label: "Throttle",
    format: (value) => value.toFixed(2)
  },
  rf_att_roll_norm: {
    name: "rf_att_roll_norm",
    label: "Att Roll",
    format: (value) => value.toFixed(2)
  },
  rf_att_pitch_norm: {
    name: "rf_att_pitch_norm",
    label: "Att Pitch",
    format: (value) => value.toFixed(2)
  },
  rf_att_yaw_norm: {
    name: "rf_att_yaw_norm",
    label: "Att Yaw",
    format: (value) => value.toFixed(2)
  },
  rf_motor_1_pct: {
    name: "rf_motor_1_pct",
    label: "Motor 1",
    unit: "%",
    format: (value) => `${Math.round(value)}%`
  },
  rf_motor_2_pct: {
    name: "rf_motor_2_pct",
    label: "Motor 2",
    unit: "%",
    format: (value) => `${Math.round(value)}%`
  }
};

export function getChannelMetadata(name: string): ChannelMetadata {
  return (
    CHANNEL_METADATA[name] || {
      name,
      label: name,
      format: (value: number) => value.toFixed(2)
    }
  );
}

export function formatSlotValue(name: string, value: number | undefined) {
  const metadata = getChannelMetadata(name);
  return {
    label: metadata.label,
    value: value == null || Number.isNaN(value) ? "-" : metadata.format(value)
  };
}
