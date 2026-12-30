import {
  BackHandler,
  Button,
  Column,
  Host,
  ModalBottomSheet,
  Text,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

export default function BackHandlerScreen() {
  const [page, setPage] = useState<'closed' | 'settings' | 'notifications'>('closed');

  return (
    <Host style={{ flex: 1 }}>
      <Column modifiers={[paddingAll(16)]} verticalArrangement={{ spacedBy: 12 }}>
        <Text>Open the sheet and select Notifications. Press Back twice.</Text>
        <Button onClick={() => setPage('settings')}>
          <Text>Open settings</Text>
        </Button>
      </Column>
      {page !== 'closed' && (
        <ModalBottomSheet skipPartiallyExpanded onDismissRequest={() => setPage('closed')}>
          <BackHandler enabled={page === 'notifications'} onBack={() => setPage('settings')} />
          <Column
            modifiers={[fillMaxWidth(), paddingAll(24)]}
            verticalArrangement={{ spacedBy: 12 }}>
            {page === 'settings' ? (
              <>
                <Text style={{ typography: 'titleLarge' }}>Settings</Text>
                <Button onClick={() => setPage('notifications')}>
                  <Text>Notifications</Text>
                </Button>
              </>
            ) : (
              <>
                <Text style={{ typography: 'titleLarge' }}>Notification settings</Text>
                <Text>Press Back to return to settings.</Text>
              </>
            )}
          </Column>
        </ModalBottomSheet>
      )}
    </Host>
  );
}
