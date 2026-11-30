import { Redirect } from 'expo-router';
import React from 'react';

/** Pairing now lives on the Device screen. Kept so existing links still resolve. */
export default function Pairing() {
  return <Redirect href="/device" />;
}
