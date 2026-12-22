import { useState } from 'react';
import { Badge, Box, Button, CircularProgress, Divider, IconButton, Popover, Skeleton, Tooltip, Typography } from '@mui/material';
import {
  Activity,
  Bell,
  BellOff,
  BedDouble,
  CalendarDays,
  CheckCheck,
  ReceiptText,
  ShieldCheck,
  Stethoscope,
  UserPlus,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { notificationsApi } from '../../services/auth';
import { useToast } from '../../contexts/ToastContext';
import { formatRelative } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { EmptyState } from '../common/States';
import type { NotificationItem } from '../../types';

interface NotificationState {
  data: NotificationItem[];
  unreadCount: number;
}

function iconForType(type: string): LucideIcon {
  if (type.startsWith('account') || type === 'account_review') return type === 'account_request' ? UserPlus : ShieldCheck;
  if (type.startsWith('invoice')) return ReceiptText;
  if (type.startsWith('patient_admitted') || type.startsWith('patient_discharged')) return BedDouble;
  if (type.startsWith('patient')) return UserRound;
  if (type.startsWith('appointment')) return CalendarDays;
  if (type.startsWith('operation')) return Activity;
  if (type.startsWith('doctor')) return Stethoscope;
  return Bell;
}

export function NotificationCenter() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);

  const query = useQuery({
    queryKey: ['notifications'],
    queryFn: () => notificationsApi.list(20),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const markRead = useMutation({
    mutationFn: (id: number) => notificationsApi.markRead(id),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previous = queryClient.getQueryData<NotificationState>(['notifications']);
      queryClient.setQueryData<NotificationState>(['notifications'], (old) => {
        if (!old) return old;
        const target = old.data.find((item) => item.id === id);
        return {
          data: old.data.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
          unreadCount: Math.max(0, old.unreadCount - (target && !target.isRead ? 1 : 0)),
        };
      });
      return { previous };
    },
    onError: (error, _id, context) => {
      if (context?.previous) queryClient.setQueryData(['notifications'], context.previous);
      toast.error(getErrorMessage(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAll = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previous = queryClient.getQueryData<NotificationState>(['notifications']);
      queryClient.setQueryData<NotificationState>(['notifications'], (old) =>
        old ? { data: old.data.map((item) => ({ ...item, isRead: true })), unreadCount: 0 } : old,
      );
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(['notifications'], context.previous);
      toast.error(getErrorMessage(error));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const unread = query.data?.unreadCount ?? 0;
  const items = query.data?.data ?? [];

  const openItem = (item: NotificationItem) => {
    if (!item.isRead) markRead.mutate(item.id);
    setAnchorEl(null);
    if (item.link) navigate(item.link);
  };

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton
          aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ''}`}
          onClick={(event) => setAnchorEl(event.currentTarget)}
          sx={{
            width: 34,
            height: 34,
            borderRadius: '6px',
            border: '1px solid',
            borderColor: anchorEl ? 'divider' : 'transparent',
            backgroundColor: anchorEl ? '#F8FAFC' : 'transparent',
          }}
        >
          <Badge badgeContent={unread} color="error" max={9} overlap="circular">
            <Bell size={18} strokeWidth={1.9} />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchorEl)}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              width: { xs: 'calc(100vw - 24px)', sm: 390 },
              maxWidth: 'calc(100vw - 24px)',
              overflow: 'hidden',
            },
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, px: 2.25, py: 1.75 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography variant="h6" component="h2" sx={{ fontSize: '0.9375rem' }}>
              Notifications
            </Typography>
            {unread > 0 && (
              <Box
                component="span"
                sx={{
                  px: 0.8,
                  height: 19,
                  display: 'inline-grid',
                  placeItems: 'center',
                  borderRadius: '4px',
                  backgroundColor: '#E6F6F4',
                  color: '#0B7C72',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {unread} new
              </Box>
            )}
          </Box>
          <Button
            size="small"
            color="inherit"
            startIcon={markAll.isPending ? <CircularProgress size={12} /> : <CheckCheck size={14} />}
            disabled={unread === 0 || markAll.isPending}
            onClick={() => markAll.mutate()}
            sx={{ fontSize: 12.5, color: 'text.secondary', mr: -0.75 }}
          >
            Mark all read
          </Button>
        </Box>
        <Divider />
        <Box sx={{ maxHeight: 430, overflowY: 'auto' }}>
          {query.isLoading && (
            <Box sx={{ p: 1 }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <Box key={index} sx={{ display: 'flex', gap: 1.25, p: 1.25 }}>
                  <Skeleton variant="rounded" width={32} height={32} />
                  <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="55%" height={18} />
                    <Skeleton variant="text" width="90%" height={16} />
                  </Box>
                </Box>
              ))}
            </Box>
          )}
          {query.isError && (
            <Box sx={{ p: 2.25 }}>
              <Typography variant="body2" sx={{ color: 'error.main', fontWeight: 600 }}>
                Notifications could not be loaded.
              </Typography>
              <Button size="small" onClick={() => query.refetch()} sx={{ mt: 0.75, px: 0 }}>
                Try again
              </Button>
            </Box>
          )}
          {!query.isLoading && !query.isError && items.length === 0 && (
            <EmptyState icon={BellOff} title="You're all caught up" description="Real system events — approvals, admissions, payments and more — will appear here." compact />
          )}
          {!query.isLoading &&
            !query.isError &&
            items.map((item) => {
              const Icon = iconForType(item.type);
              return (
                <Box
                  key={item.id}
                  component="button"
                  type="button"
                  onClick={() => openItem(item)}
                  sx={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 1.25,
                    textAlign: 'left',
                    border: 0,
                    borderBottom: '1px solid',
                    borderColor: 'divider',
                    backgroundColor: item.isRead ? '#FFFFFF' : '#F7FAFF',
                    px: 2.25,
                    py: 1.4,
                    cursor: 'pointer',
                    color: 'text.primary',
                    transition: 'background-color 140ms ease',
                    '&:hover, &:focus-visible': { backgroundColor: '#F1F5F9', outline: 'none' },
                    '&:last-of-type': { borderBottom: 0 },
                  }}
                >
                  <Box
                    sx={{
                      width: 32,
                      height: 32,
                      borderRadius: '5px',
                      display: 'grid',
                      placeItems: 'center',
                      backgroundColor: item.isRead ? '#F1F5F9' : '#E6F6F4',
                      color: item.isRead ? '#64748B' : '#0B7C72',
                      flexShrink: 0,
                      mt: 0.15,
                    }}
                  >
                    <Icon size={15} />
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: item.isRead ? 500 : 700, lineHeight: 1.4 }}>
                      {item.title}
                    </Typography>
                    <Typography variant="caption" component="p" sx={{ color: 'text.secondary', mt: 0.3, lineHeight: 1.5 }}>
                      {item.message}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.45, fontSize: '0.6875rem' }}>
                      {formatRelative(item.createdAt)}
                    </Typography>
                  </Box>
                  {!item.isRead && <Box sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: '#0D9488', mt: 0.8, flexShrink: 0 }} />}
                </Box>
              );
            })}
        </Box>
      </Popover>
    </>
  );
}
