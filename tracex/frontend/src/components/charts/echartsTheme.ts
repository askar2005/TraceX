import * as echarts from 'echarts';

export const TRACEX_CHART_PALETTE = [
  '#A6B497', // muted olive
  '#829BB9', // slate blue
  '#D8B66A', // medium amber
  '#E59A72', // high coral
  '#91B59A', // low sage
  '#EF7777', // critical red
];

export const TRACEX_TOOLTIP_STYLE = {
  backgroundColor: '#121411',
  borderColor: '#303630',
  borderWidth: 1,
  textStyle: {
    color: '#F1F3EE',
    fontSize: 12,
    fontFamily: 'Inter, system-ui, sans-serif',
  },
  padding: [8, 12],
};

export const TRACEX_AXIS_LABEL = {
  color: '#818982',
  fontSize: 11,
  fontFamily: 'Inter, system-ui, sans-serif',
};

export const TRACEX_SPLIT_LINE = {
  lineStyle: {
    color: 'rgba(255, 255, 255, 0.05)',
    type: 'dashed' as const,
  },
};

export type TraceXChartOption = echarts.EChartsOption;
