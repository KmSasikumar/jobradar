import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

// The app always shows the live JobRadar site; no tracker data or
// credentials are bundled in the app itself.
const LIVE_URL = 'https://jobradar-cm2h.onrender.com';

export default function App() {
  const webViewRef = useRef<WebView>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleRetry = () => {
    setLoadError(null);
    webViewRef.current?.reload();
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#040711" />
      {loadError ? (
        <View style={styles.stateBox}>
          <Text style={styles.brand}>JobRadar</Text>
          <Text style={styles.title}>Unable to reach Mission Control</Text>
          <Text style={styles.subtitle}>
            The server may be waking up from sleep or your connection dropped.
          </Text>
          <Pressable style={styles.retryBtn} onPress={handleRetry}>
            <Text style={styles.retryText}>Retry Connection</Text>
          </Pressable>
        </View>
      ) : (
        <WebView
          ref={webViewRef}
          source={{ uri: LIVE_URL }}
          style={styles.webview}
          geolocationEnabled
          domStorageEnabled
          javaScriptEnabled
          pullToRefreshEnabled
          startInLoadingState
          onError={(syntheticEvent) => {
            const { description } = syntheticEvent.nativeEvent;
            setLoadError(description || 'Network error');
          }}
          renderLoading={() => (
            <View style={styles.stateBox}>
              <Text style={styles.brand}>JobRadar</Text>
              <ActivityIndicator size="large" color="#10b981" style={styles.spinner} />
              <Text style={styles.subtitle}>Connecting to Mission Control…</Text>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#040711' },
  webview: { flex: 1, backgroundColor: '#040711' },
  stateBox: {
    position: 'absolute',
    inset: 0,
    flex: 1,
    backgroundColor: '#040711',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  brand: {
    color: '#34d399',
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  spinner: { marginVertical: 18 },
  title: {
    color: '#f8fafc',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 14,
    textAlign: 'center',
  },
  subtitle: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    marginTop: 20,
    backgroundColor: '#10b981',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: {
    color: '#042f2e',
    fontSize: 14,
    fontWeight: '700',
  },
});
