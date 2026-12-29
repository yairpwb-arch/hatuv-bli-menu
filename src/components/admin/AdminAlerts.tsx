import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useNotificationSetup } from '@/hooks/useNotificationSetup';
import { toast } from '@/hooks/use-toast';

/**
 * Admin, on a phone: registers it for the coaches' alerts (a WhatsApp message that didn't go out).
 * Admins never reach the trainee's settings, so this is the only place they're asked.
 * Already on: the phone's token is refreshed quietly, and nothing is shown.
 */
export function AdminAlerts({ userId }: { userId: string }) {
  const { enableNotifications, getPermissionStatus } = useNotificationSetup();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let gone = false;
    (async () => {
      const [granted, { data, error }] = await Promise.all([
        getPermissionStatus(),
        // notification_settings isn't in the generated types yet.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (supabase as any).from('notification_settings').select('notifications_enabled, player_id').eq('user_id', userId).maybeSingle(),
      ]);
      if (gone || error) return;
      if (granted && data?.notifications_enabled && data.player_id) await enableNotifications(userId);
      else setAsk(true);
    })();
    return () => {
      gone = true;
    };
  }, [userId, enableNotifications, getPermissionStatus]);

  if (!ask) return null;

  const turnOn = async () => {
    setBusy(true);
    const ok = await enableNotifications(userId);
    setBusy(false);
    if (ok) setAsk(false);
    toast(
      ok
        ? { title: 'ההתראות פועלות', description: 'נעדכן אתכם כאן כשהודעת וואטסאפ לא נשלחת' }
        : { title: 'ההתראות לא הופעלו', description: 'צריך לאשר התראות לאפליקציה בהגדרות הטלפון, ולנסות שוב', variant: 'destructive' },
    );
  };

  return (
    <div className="mb-4 flex items-center gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3">
      <BellRing className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">התראות על תקלות</p>
        <p className="text-xs text-muted-foreground">שנדע מיד כשהודעת וואטסאפ לא נשלחת ללקוח או לקהילה</p>
      </div>
      <Button size="sm" onClick={turnOn} disabled={busy}>{busy ? 'מפעילים…' : 'הפעלה'}</Button>
    </div>
  );
}
