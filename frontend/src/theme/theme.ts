import { alpha, createTheme } from '@mui/material/styles';

export const appColors = {
  navy: '#16324F',
  navyDeep: '#0E2439',
  navySoft: '#1F4266',
  blue: '#2563EB',
  blueSoft: '#EEF4FF',
  teal: '#0D9488',
  tealBright: '#2DD4BF',
  tealSoft: '#E6F6F4',
  amber: '#D97706',
  amberSoft: '#FFF7E6',
  rose: '#DC2626',
  roseSoft: '#FEF2F2',
  background: '#F4F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  text: '#162337',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  success: '#16A34A',
} as const;

const inter = '"Inter Variable", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const manrope = '"Manrope Variable", "Manrope", "Inter Variable", sans-serif';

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
      dark: '#0B7C72',
      light: appColors.tealBright,
      contrastText: '#FFFFFF',
    },
    info: { main: appColors.blue, dark: '#1D4ED8', light: '#60A5FA', contrastText: '#FFFFFF' },
    success: { main: appColors.success, dark: '#15803D', light: '#4ADE80' },
    warning: { main: appColors.amber, dark: '#B45309', light: '#FBBF24' },
    error: { main: appColors.rose, dark: '#B91C1C', light: '#F87171' },
    background: { default: appColors.background, paper: appColors.surface },
    text: { primary: appColors.text, secondary: appColors.textSecondary, disabled: appColors.textMuted },
    divider: appColors.border,
    grey: {
      50: '#F8FAFC',
      100: '#F1F5F9',
      200: '#E2E8F0',
      300: '#CBD5E1',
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
    fontSize: 14,
    htmlFontSize: 16,
    h1: { fontFamily: manrope, fontWeight: 800, fontSize: '2.25rem', lineHeight: 1.15, letterSpacing: '-0.03em', color: appColors.text },
    h2: { fontFamily: manrope, fontWeight: 800, fontSize: '1.875rem', lineHeight: 1.2, letterSpacing: '-0.025em', color: appColors.text },
    h3: { fontFamily: manrope, fontWeight: 800, fontSize: '1.625rem', lineHeight: 1.22, letterSpacing: '-0.02em', color: appColors.text },
    h4: { fontFamily: manrope, fontWeight: 800, fontSize: '1.375rem', lineHeight: 1.28, letterSpacing: '-0.02em', color: appColors.text },
    h5: { fontFamily: manrope, fontWeight: 700, fontSize: '1.125rem', lineHeight: 1.35, letterSpacing: '-0.015em', color: appColors.text },
    h6: { fontFamily: manrope, fontWeight: 700, fontSize: '1rem', lineHeight: 1.4, letterSpacing: '-0.01em', color: appColors.text },
    subtitle1: { fontWeight: 600, fontSize: '0.9375rem', lineHeight: 1.5 },
    subtitle2: { fontWeight: 600, fontSize: '0.8125rem', lineHeight: 1.45 },
    body1: { fontSize: '0.90625rem', lineHeight: 1.6 },
    body2: { fontSize: '0.84375rem', lineHeight: 1.55 },
    caption: { fontSize: '0.75rem', lineHeight: 1.45, letterSpacing: '0.005em' },
    overline: { fontFamily: manrope, fontWeight: 700, fontSize: '0.6875rem', letterSpacing: '0.11em', lineHeight: 1.5 },
    button: { fontFamily: inter, fontWeight: 600, fontSize: '0.84375rem', letterSpacing: 0, textTransform: 'none' },
  },
  shape: { borderRadius: 12 },
  shadows: [
    'none',
    '0 1px 2px rgba(16, 24, 40, 0.05)',
    '0 1px 3px rgba(16, 24, 40, 0.08), 0 1px 2px rgba(16, 24, 40, 0.04)',
    '0 4px 10px rgba(16, 24, 40, 0.06), 0 1px 3px rgba(16, 24, 40, 0.04)',
    '0 8px 20px rgba(16, 24, 40, 0.08), 0 2px 6px rgba(16, 24, 40, 0.04)',
    '0 12px 28px rgba(16, 24, 40, 0.10), 0 3px 8px rgba(16, 24, 40, 0.05)',
    '0 16px 36px rgba(16, 24, 40, 0.12), 0 4px 10px rgba(16, 24, 40, 0.05)',
    '0 20px 44px rgba(16, 24, 40, 0.14)',
    ...Array(17).fill('0 24px 56px rgba(16, 24, 40, 0.16)'),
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
        '::selection': { backgroundColor: alpha(appColors.teal, 0.22) },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 9,
          minHeight: 38,
          paddingInline: 16,
          fontWeight: 600,
          whiteSpace: 'nowrap',
          '&.Mui-focusVisible': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.25)}` },
        },
        sizeSmall: { minHeight: 32, paddingInline: 12, fontSize: '0.8125rem', borderRadius: 8 },
        sizeLarge: { minHeight: 44, paddingInline: 20, fontSize: '0.90625rem' },
        containedPrimary: {
          backgroundColor: appColors.navy,
          '&:hover': { backgroundColor: appColors.navyDeep },
          '&.Mui-disabled': { backgroundColor: '#CBD5E1', color: '#FFFFFF' },
        },
        containedSecondary: { '&:hover': { backgroundColor: '#0B7C72' } },
        outlined: {
          borderColor: appColors.borderStrong,
          color: appColors.text,
          backgroundColor: '#FFFFFF',
          '&:hover': { borderColor: '#94A3B8', backgroundColor: appColors.surfaceMuted },
        },
        text: { '&:hover': { backgroundColor: alpha(appColors.navy, 0.05) } },
        startIcon: { marginRight: 7, '& > *:nth-of-type(1)': { fontSize: '1.05em' } },
        endIcon: { marginLeft: 7 },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          borderRadius: 9,
          color: appColors.textSecondary,
          transition: 'background-color 160ms ease, color 160ms ease',
          '&:hover': { backgroundColor: alpha(appColors.navy, 0.06), color: appColors.text },
          '&.Mui-focusVisible': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.25)}` },
        },
        sizeSmall: { padding: 6 },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          borderRadius: 14,
          border: `1px solid ${appColors.border}`,
          backgroundColor: appColors.surface,
          boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04)',
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        rounded: { borderRadius: 12 },
        outlined: { borderColor: appColors.border },
      },
    },
    MuiPopover: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 16px 40px rgba(16, 24, 40, 0.12), 0 2px 6px rgba(16, 24, 40, 0.05)',
          borderRadius: 12,
          backgroundImage: 'none',
        },
      },
    },
    MuiMenu: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 16px 40px rgba(16, 24, 40, 0.12), 0 2px 6px rgba(16, 24, 40, 0.05)',
          borderRadius: 11,
          marginTop: 6,
          minWidth: 190,
        },
        list: { padding: '6px' },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontSize: '0.84375rem',
          fontWeight: 500,
          minHeight: 36,
          gap: 10,
          padding: '7px 10px',
          '&:hover': { backgroundColor: appColors.surfaceMuted },
          '&.Mui-selected': { backgroundColor: appColors.blueSoft, color: appColors.blue, fontWeight: 600 },
          '&.Mui-selected:hover': { backgroundColor: '#E3EDFF' },
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 16,
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 28px 60px rgba(15, 30, 50, 0.20)',
          backgroundImage: 'none',
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: { fontFamily: manrope, fontWeight: 800, fontSize: '1.125rem', letterSpacing: '-0.015em', padding: '22px 24px 6px' },
      },
    },
    MuiDialogContent: {
      styleOverrides: { root: { padding: '12px 24px 8px' } },
    },
    MuiDialogActions: {
      styleOverrides: { root: { padding: '14px 24px 22px', gap: 8 } },
    },
    MuiBackdrop: {
      styleOverrides: { root: { backgroundColor: 'rgba(12, 26, 43, 0.44)', backdropFilter: 'blur(2px)' } },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: { backgroundImage: 'none' },
      },
    },
    MuiTextField: {
      defaultProps: { size: 'small', fullWidth: true },
    },
    MuiFormControl: {
      defaultProps: { size: 'small' },
    },
    MuiInputLabel: {
      styleOverrides: {
        root: { fontSize: '0.875rem', color: '#475569', fontWeight: 500 },
        asterisk: { color: appColors.rose },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 9,
          backgroundColor: '#FFFFFF',
          fontSize: '0.875rem',
          transition: 'box-shadow 160ms ease, background-color 160ms ease',
          '& .MuiOutlinedInput-notchedOutline': { borderColor: appColors.borderStrong, transition: 'border-color 160ms ease' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#94A3B8' },
          '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(appColors.blue, 0.13)}` },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: appColors.blue, borderWidth: 1.5 },
          '&.Mui-error.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(appColors.rose, 0.12)}` },
          '&.Mui-disabled': { backgroundColor: '#F8FAFC' },
        },
        input: { padding: '10px 12px', '&::placeholder': { color: '#94A3B8', opacity: 1 } },
        inputSizeSmall: { padding: '9.5px 12px' },
        multiline: { padding: 0 },
        notchedOutline: {},
      },
    },
    MuiFormHelperText: {
      styleOverrides: { root: { marginLeft: 2, marginRight: 0, fontSize: '0.75rem', lineHeight: 1.45 } },
    },
    MuiCardContent: { styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } } },
    MuiCardHeader: {
      styleOverrides: {
        root: { padding: '18px 20px 0' },
        title: { fontFamily: manrope, fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.01em' },
        subheader: { fontSize: '0.8125rem', marginTop: 2 },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: `1px solid #EDF1F6`, padding: '12px 16px', fontSize: '0.84375rem', verticalAlign: 'middle' },
        head: {
          fontWeight: 700,
          fontSize: '0.6875rem',
          textTransform: 'uppercase',
          letterSpacing: '0.075em',
          color: appColors.textSecondary,
          backgroundColor: '#F8FAFC',
          borderBottom: `1px solid ${appColors.border}`,
          paddingTop: 11,
          paddingBottom: 11,
          whiteSpace: 'nowrap',
        },
        sizeSmall: { padding: '8px 12px' },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: 'background-color 140ms ease',
          '&:hover': { backgroundColor: '#F8FAFC' },
          '&:last-of-type td': { borderBottom: 0 },
        },
        head: { '&:hover': { backgroundColor: '#F8FAFC' } },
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
        root: { borderTop: `1px solid ${appColors.border}`, minHeight: 52 },
        toolbar: { minHeight: 52, paddingLeft: 16 },
        selectLabel: { fontSize: '0.8125rem' },
        displayedRows: { fontSize: '0.8125rem' },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { borderRadius: 7, fontWeight: 600, fontSize: '0.75rem', height: 25, letterSpacing: '0.005em' },
        sizeSmall: { height: 22, fontSize: '0.6875rem', borderRadius: 6 },
        label: { paddingLeft: 8, paddingRight: 8 },
        outlined: { borderWidth: 1 },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 44 },
        indicator: { height: 2.5, borderRadius: 2, backgroundColor: appColors.teal },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          fontSize: '0.875rem',
          minHeight: 44,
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
          fontSize: '0.8125rem',
          padding: '6px 12px',
          color: appColors.textSecondary,
          borderColor: appColors.border,
          gap: 6,
          '&.Mui-selected': { backgroundColor: appColors.navy, color: '#FFFFFF', '&:hover': { backgroundColor: appColors.navyDeep } },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: { grouped: { '&:not(:first-of-type)': { borderLeftColor: appColors.border } } },
    },
    MuiAlert: {
      styleOverrides: {
        root: { borderRadius: 10, fontSize: '0.84375rem', padding: '10px 14px', alignItems: 'center', border: '1px solid transparent' },
        standardError: { backgroundColor: '#FEF2F2', borderColor: '#FECACA', color: '#991B1B' },
        standardWarning: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A', color: '#92400E' },
        standardSuccess: { backgroundColor: '#ECFDF3', borderColor: '#BBF7D0', color: '#166534' },
        standardInfo: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', color: '#1E40AF' },
        icon: { padding: 0, marginRight: 8, alignItems: 'center' },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { height: 7, borderRadius: 99, backgroundColor: '#E8EDF3' },
        bar: { borderRadius: 99 },
      },
    },
    MuiSkeleton: {
      styleOverrides: { root: { backgroundColor: 'rgba(22, 50, 79, 0.07)' }, rounded: { borderRadius: 8 } },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: {
          backgroundColor: '#0F2236',
          fontSize: '0.75rem',
          fontWeight: 500,
          padding: '6px 10px',
          borderRadius: 7,
          maxWidth: 280,
          boxShadow: '0 8px 20px rgba(15, 30, 50, 0.22)',
        },
        arrow: { color: '#0F2236' },
      },
    },
    MuiAutocomplete: {
      styleOverrides: {
        paper: {
          border: `1px solid ${appColors.border}`,
          boxShadow: '0 16px 40px rgba(16, 24, 40, 0.12)',
          borderRadius: 11,
          marginTop: 4,
        },
        option: { fontSize: '0.84375rem', borderRadius: 7, margin: '2px 6px', padding: '8px 10px', '&[aria-selected="true"]': { backgroundColor: `${appColors.blueSoft} !important` } },
        listbox: { padding: '4px 0' },
        inputRoot: { paddingTop: 2, paddingBottom: 2 },
        noOptions: { fontSize: '0.8125rem' },
      },
    },
    MuiDivider: { styleOverrides: { root: { borderColor: appColors.border } } },
    MuiAvatar: {
      styleOverrides: {
        root: { fontFamily: manrope, fontWeight: 700, fontSize: '0.8125rem', backgroundColor: '#E8EEF5', color: appColors.navy },
      },
    },
    MuiListItemButton: {
      styleOverrides: { root: { borderRadius: 9 } },
    },
    MuiListItemText: {
      styleOverrides: { primary: { fontSize: '0.875rem', fontWeight: 600 }, secondary: { fontSize: '0.75rem' } },
    },
    MuiSvgIcon: { styleOverrides: { root: { fontSize: 20 } } },
    MuiBadge: { styleOverrides: { badge: { fontWeight: 700, fontSize: '0.625rem', minWidth: 16, height: 16, padding: '0 4px' } } },
    MuiFormControlLabel: { styleOverrides: { label: { fontSize: '0.84375rem' } } },
    MuiCheckbox: { styleOverrides: { root: { padding: 6 } } },
    MuiRadio: { styleOverrides: { root: { padding: 6 } } },
    MuiSwitch: { styleOverrides: { root: { padding: 7 } } },
  },
});
