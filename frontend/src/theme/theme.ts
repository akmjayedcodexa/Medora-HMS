import { alpha, createTheme } from '@mui/material/styles';

/**
 * Medora design tokens — a restrained "clinical operations ledger" identity.
 * Sharp geometry (6–10 px radii), hairline rules, dense tables and a calm
 * navy/teal palette. Decoration is limited to the brand mark and data marks.
 */
export const appColors = {
  navy: '#16324F',
  navyDeep: '#0D2237',
  navySoft: '#22425F',
  blue: '#2563EB',
  blueSoft: '#EEF4FF',
  teal: '#0D9488',
  tealDeep: '#0B7A70',
  tealBright: '#2DD4BF',
  tealSoft: '#E6F6F4',
  amber: '#B45309',
  amberSoft: '#FFF6E8',
  rose: '#C81E1E',
  roseSoft: '#FEF2F2',
  background: '#F2F5F9',
  surface: '#FFFFFF',
  surfaceMuted: '#F7F9FC',
  text: '#162337',
  textSecondary: '#5E6E82',
  textMuted: '#8A99AC',
  border: '#DEE6EF',
  borderStrong: '#C4D0DD',
  success: '#16803C',
} as const;

const inter = '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const manrope = '"Manrope Variable", "Manrope", "Inter Variable", sans-serif';
const mono = 'ui-monospace, "SFMono-Regular", "Menlo", "Consolas", monospace';

export const theme = createTheme({
  breakpoints: {
    values: { xs: 0, sm: 600, md: 900, lg: 1200, xl: 1536 },
  },
  palette: {
    mode: 'light',
    primary: {
      main: appColors.navy,
      dark: appColors.navyDeep,
      light: appColors.navySoft,
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: appColors.teal,
      dark: appColors.tealDeep,
      light: appColors.tealBright,
      contrastText: '#FFFFFF',
    },
    info: { main: appColors.blue, dark: '#1D4ED8', light: '#60A5FA', contrastText: '#FFFFFF' },
    success: { main: appColors.success, dark: '#126530', light: '#4ADE80' },
    warning: { main: '#C2740C', dark: appColors.amber, light: '#FBBF24' },
    error: { main: appColors.rose, dark: '#A31616', light: '#F87171' },
    background: { default: appColors.background, paper: appColors.surface },
    text: { primary: appColors.text, secondary: appColors.textSecondary, disabled: appColors.textMuted },
    divider: appColors.border,
    grey: {
      50: '#F7F9FC',
      100: '#EEF2F7',
      200: '#DEE6EF',
      300: '#C4D0DD',
      400: '#94A3B8',
      500: '#64748B',
      600: '#475569',
      700: '#334155',
      800: '#1E293B',
      900: '#0F172A',
    },
  },
  typography: {
    fontFamily: inter,
    fontSize: 13.5,
    htmlFontSize: 16,
    h1: { fontFamily: manrope, fontWeight: 800, fontSize: '2.1rem', lineHeight: 1.15, letterSpacing: '-0.03em', color: appColors.text },
    h2: { fontFamily: manrope, fontWeight: 800, fontSize: '1.75rem', lineHeight: 1.2, letterSpacing: '-0.025em', color: appColors.text },
    h3: { fontFamily: manrope, fontWeight: 800, fontSize: '1.5rem', lineHeight: 1.22, letterSpacing: '-0.022em', color: appColors.text },
    h4: { fontFamily: manrope, fontWeight: 800, fontSize: '1.3125rem', lineHeight: 1.25, letterSpacing: '-0.022em', color: appColors.text },
    h5: { fontFamily: manrope, fontWeight: 700, fontSize: '1.0625rem', lineHeight: 1.35, letterSpacing: '-0.015em', color: appColors.text },
    h6: { fontFamily: manrope, fontWeight: 700, fontSize: '0.9375rem', lineHeight: 1.4, letterSpacing: '-0.012em', color: appColors.text },
    subtitle1: { fontWeight: 600, fontSize: '0.875rem', lineHeight: 1.5 },
    subtitle2: { fontWeight: 600, fontSize: '0.8125rem', lineHeight: 1.45 },
    body1: { fontSize: '0.875rem', lineHeight: 1.6 },
    body2: { fontSize: '0.8125rem', lineHeight: 1.55 },
    caption: { fontSize: '0.71875rem', lineHeight: 1.45, letterSpacing: '0.005em' },
    overline: { fontFamily: manrope, fontWeight: 700, fontSize: '0.65625rem', letterSpacing: '0.13em', lineHeight: 1.5 },
    button: { fontFamily: inter, fontWeight: 600, fontSize: '0.8125rem', letterSpacing: '0.002em', textTransform: 'none' },
  },
  shape: { borderRadius: 8 },
  shadows: [
    'none',
    '0 1px 2px rgba(15, 31, 48, 0.05)',
    '0 2px 6px rgba(15, 31, 48, 0.07)',
    '0 4px 10px rgba(15, 31, 48, 0.07), 0 1px 2px rgba(15, 31, 48, 0.04)',
    '0 8px 18px rgba(15, 31, 48, 0.09), 0 2px 4px rgba(15, 31, 48, 0.04)',
    '0 12px 26px rgba(15, 31, 48, 0.11), 0 2px 6px rgba(15, 31, 48, 0.05)',
    '0 16px 34px rgba(15, 31, 48, 0.13), 0 3px 8px rgba(15, 31, 48, 0.05)',
    '0 20px 42px rgba(15, 31, 48, 0.15)',
    ...Array(17).fill('0 24px 54px rgba(15, 31, 48, 0.17)'),
  ] as unknown as import('@mui/material/styles').Shadows,
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: appColors.background,
          color: appColors.text,
          fontFamily: inter,
          WebkitFontSmoothing: 'antialiased',
          MozOsxFontSmoothing: 'grayscale',
          textRendering: 'optimizeLegibility',
          fontFeatureSettings: '"cv02", "cv03", "cv04", "cv11"',
        },
        '::selection': { backgroundColor: alpha(appColors.teal, 0.20) },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 6,
          minHeight: 36,
          paddingInline: 14,
          fontWeight: 600,
          whiteSpace: 'nowrap',
          '&.Mui-focusVisible': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.24)}` },
        },
        sizeSmall: { minHeight: 30, paddingInline: 10, fontSize: '0.78125rem', borderRadius: 5 },
        sizeLarge: { minHeight: 42, paddingInline: 18, fontSize: '0.875rem' },
        containedPrimary: {
          backgroundColor: appColors.navy,
          '&:hover': { backgroundColor: appColors.navyDeep },
          '&.Mui-disabled': { backgroundColor: '#C4D0DD', color: '#FFFFFF' },
        },
        containedSecondary: { '&:hover': { backgroundColor: appColors.tealDeep } },
        outlined: {
          borderColor: appColors.borderStrong,
          color: appColors.text,
          backgroundColor: '#FFFFFF',
          '&:hover': { borderColor: '#8FA1B5', backgroundColor: appColors.surfaceMuted },
        },
        text: { '&:hover': { backgroundColor: alpha(appColors.navy, 0.05) } },
        startIcon: { marginRight: 6, '& > *:nth-of-type(1)': { fontSize: '1.02em' } },
        endIcon: { marginLeft: 6 },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          color: appColors.textSecondary,
          transition: 'background-color 150ms ease, color 150ms ease, border-color 150ms ease',
          '&:hover': { backgroundColor: alpha(appColors.navy, 0.06), color: appColors.text },
          '&.Mui-focusVisible': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.24)}` },
        },
        sizeSmall: { padding: 6 },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          borderRadius: 10,
          border: `1px solid ${appColors.border}`,
          backgroundColor: appColors.surface,
          boxShadow: 'none',
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        rounded: { borderRadius: 8 },
        outlined: { borderColor: appColors.border },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 14px 36px rgba(13, 34, 55, 0.14), 0 2px 5px rgba(13, 34, 55, 0.05)',
          borderRadius: 8,
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 14px 36px rgba(13, 34, 55, 0.14), 0 2px 5px rgba(13, 34, 55, 0.05)',
          borderRadius: 8,
          marginTop: 5,
          minWidth: 190,
        },
        list: { padding: '5px' },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          borderRadius: 5,
          fontSize: '0.8125rem',
          fontWeight: 500,
          minHeight: 34,
          gap: 9,
          padding: '6px 9px',
          '&:hover': { backgroundColor: appColors.surfaceMuted },
          '&.Mui-selected': { backgroundColor: appColors.blueSoft, color: appColors.blue, fontWeight: 600 },
          '&.Mui-selected:hover': { backgroundColor: '#E2ECFF' },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 12,
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 26px 60px rgba(13, 34, 55, 0.22)',
          backgroundImage: 'none',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: { fontFamily: manrope, fontWeight: 800, fontSize: '1.0625rem', letterSpacing: '-0.015em', padding: '20px 22px 6px' },
      },
    },
    MuiDialogContent: {
      styleOverrides: { root: { padding: '12px 22px 8px' } },
    },
    MuiDialogActions: {
      styleOverrides: { root: { padding: '14px 22px 20px', gap: 8 } },
    },
    MuiBackdrop: {
      styleOverrides: { root: { backgroundColor: 'rgba(10, 24, 40, 0.46)' } },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundImage: 'none' } },
    },
    MuiTextField: {
      defaultProps: { size: 'small', fullWidth: true },
    },
    MuiFormControl: {
      defaultProps: { size: 'small' },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: { fontSize: '0.84375rem', color: '#516175', fontWeight: 500 },
        asterisk: { color: appColors.rose },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 6,
          backgroundColor: '#FFFFFF',
          fontSize: '0.84375rem',
          transition: 'box-shadow 150ms ease, background-color 150ms ease',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: appColors.borderStrong, transition: 'border-color 150ms ease' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#8FA1B5' },
          '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.12)}` },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: appColors.blue, borderWidth: 1.5 },
          '&.Mui-error.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(appColors.rose, 0.11)}` },
          '&.Mui-disabled': { backgroundColor: '#F5F7FA' },
        },
        input: { padding: '9px 11px', '&::placeholder': { color: '#8A99AC', opacity: 1 } },
        inputSizeSmall: { padding: '8.5px 11px' },
        multiline: { padding: 0 },
      },
    },
    MuiFormHelperText: {
      styleOverrides: { root: { marginLeft: 2, marginRight: 0, fontSize: '0.71875rem', lineHeight: 1.45 } },
    },
    MuiCardContent: { styleOverrides: { root: { padding: 18, '&:last-child': { paddingBottom: 18 } } } },
    MuiCardHeader: {
      styleOverrides: {
        root: { padding: '16px 18px 0' },
        title: { fontFamily: manrope, fontWeight: 700, fontSize: '0.9375rem', letterSpacing: '-0.012em' },
        subheader: { fontSize: '0.78125rem', marginTop: 2 },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: '1px solid #ECF0F5', padding: '10px 14px', fontSize: '0.8125rem', verticalAlign: 'middle' },
        head: {
          fontWeight: 700,
          fontSize: '0.65625rem',
          textTransform: 'uppercase',
          letterSpacing: '0.085em',
          color: '#5B6B80',
          backgroundColor: '#F7F9FC',
          borderBottom: `1px solid ${appColors.border}`,
          paddingTop: 10,
          paddingBottom: 10,
          whiteSpace: 'nowrap',
        },
        sizeSmall: { padding: '7px 10px' },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 130ms ease',
          '&:hover': { backgroundColor: '#F8FAFC' },
          '&:last-of-type td': { borderBottom: 0 },
        },
        head: { '&:hover': { backgroundColor: '#F7F9FC' } },
      },
    },
    MuiTableSortLabel: {
      styleOverrides: {
        root: {
          fontSize: 'inherit',
          fontWeight: 'inherit',
          letterSpacing: 'inherit',
          color: 'inherit !important',
          '&.Mui-active': { color: `${appColors.navy} !important` },
          '&.Mui-active .MuiTableSortLabel-icon': { color: appColors.teal },
        },
      },
    },
    MuiTablePagination: {
      styleOverrides: {
        root: { borderTop: `1px solid ${appColors.border}`, minHeight: 48 },
        toolbar: { minHeight: 48, paddingLeft: 14 },
        selectLabel: { fontSize: '0.78125rem' },
        displayedRows: { fontSize: '0.78125rem' },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 4, fontWeight: 600, fontSize: '0.71875rem', height: 23, letterSpacing: '0.005em' },
        sizeSmall: { height: 20, fontSize: '0.65625rem', borderRadius: 4 },
        label: { paddingLeft: 7, paddingRight: 7 },
        outlined: { borderWidth: 1 },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 42 },
        indicator: { height: 2, borderRadius: 0, backgroundColor: appColors.teal },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.84375rem',
          minHeight: 42,
          paddingInline: 14,
          color: appColors.textSecondary,
          '&.Mui-selected': { color: appColors.navy },
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.78125rem',
          padding: '5px 11px',
          color: appColors.textSecondary,
          borderColor: appColors.border,
          gap: 5,
          '&.Mui-selected': { backgroundColor: appColors.navy, color: '#FFFFFF', '&:hover': { backgroundColor: appColors.navyDeep } },
        },
        sizeSmall: { borderRadius: 5 },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: { grouped: { '&:not(:first-of-type)': { borderLeftColor: appColors.border } } },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 6, fontSize: '0.8125rem', padding: '9px 13px', alignItems: 'center', border: '1px solid transparent' },
        standardError: { backgroundColor: '#FEF2F2', borderColor: '#F7C6C6', color: '#8F1717' },
        standardWarning: { backgroundColor: '#FFF8EC', borderColor: '#F5D9A8', color: '#88420A' },
        standardSuccess: { backgroundColor: '#ECFDF3', borderColor: '#B5E8C8', color: '#126530' },
        standardInfo: { backgroundColor: '#EEF4FF', borderColor: '#C7D9FB', color: '#1C45A6' },
        icon: { padding: 0, marginRight: 8, alignItems: 'center' },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { height: 6, borderRadius: 2, backgroundColor: '#E5EBF2' },
        bar: { borderRadius: 2 },
      },
    },
    MuiSkeleton: {
      styleOverrides: { root: { backgroundColor: 'rgba(22, 50, 79, 0.065)' }, rounded: { borderRadius: 5 } },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: '#0C2034',
          fontSize: '0.71875rem',
          fontWeight: 500,
          padding: '5px 9px',
          borderRadius: 4,
          maxWidth: 280,
          boxShadow: '0 8px 18px rgba(9, 24, 40, 0.22)',
        },
        arrow: { color: '#0C2034' },
      },
    },
    MuiAutocomplete: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 14px 36px rgba(15, 31, 48, 0.14)',
          borderRadius: 8,
          marginTop: 4,
        },
        option: { fontSize: '0.8125rem', borderRadius: 5, margin: '2px 5px', padding: '7px 9px', '&[aria-selected="true"]': { backgroundColor: `${appColors.blueSoft} !important` } },
        listbox: { padding: '4px 0' },
        noOptions: { fontSize: '0.78125rem' },
      },
    },
    MuiDivider: { styleOverrides: { root: { borderColor: appColors.border } } },
    MuiAvatar: {
      styleOverrides: {
        root: { fontFamily: manrope, fontWeight: 700, fontSize: '0.78125rem', backgroundColor: '#E8EEF5', color: appColors.navy },
      },
    },
    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: 6 } },
    },
    MuiSvgIcon: { styleOverrides: { root: { fontSize: 20 } } },
    MuiBadge: { styleOverrides: { badge: { fontWeight: 700, fontSize: '0.625rem', minWidth: 16, height: 16, padding: '0 4px', borderRadius: 4 } } },
    MuiFormControlLabel: { styleOverrides: { label: { fontSize: '0.8125rem' } } },
    MuiCheckbox: { styleOverrides: { root: { padding: 6, borderRadius: 4 } } },
    MuiSwitch: { styleOverrides: { root: { padding: 7 } } },
    MuiTableContainer: { styleOverrides: { root: { borderRadius: 0 } } },
    MuiSelect: { styleOverrides: { select: { fontSize: '0.84375rem' } } },
  },
});

export const monoFont = mono;
