import React from 'react';
import {StyleSheet, View} from 'react-native';
import {WebView} from '@amazon-devices/webview';

export const App = () => (
  <View style={styles.container}>
    <WebView
      style={styles.webview}
      source={{uri: 'file:///pkg/assets/web/index.html'}}
      javaScriptEnabled
      domStorageEnabled
      allowFileAccess
      allowSystemKeyEvents
      allowsDefaultMediaControl={false}
    />
  </View>
);

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000000'},
  webview: {flex: 1, backgroundColor: '#000000'},
});
