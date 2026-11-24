import React from 'react';
import { SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

// The app always shows the live JobRadar site; no tracker data or
// credentials are bundled in the app itself.
const LIVE_URL = 'https://jobradar-cm2h.onrender.com';

export default function App() {
  return (
    <SafeAreaView style={styles.container}>
      <WebView
        source={{ uri: LIVE_URL }}
        geolocationEnabled
        domStorageEnabled
        javaScriptEnabled
        pullToRefreshEnabled
        startInLoadingState
        renderLoading={() => (
          <View style={styles.loading}>
            <Text>Loading JobRadar…</Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
