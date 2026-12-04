import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANDROID_PUSH_CHANNEL,
  isNotificationAllowedByPrefs,
  isValidPushToken,
  normalizePushPlatform,
} from './pushBridge';

test('isValidPushToken validates FCM token format safely', () => {
  assert.equal(isValidPushToken('short'), false);
  assert.equal(isValidPushToken('token with spaces that is long enough 123456'), false);
  assert.equal(isValidPushToken(''), false);
  assert.equal(isValidPushToken(null), false);
  assert.equal(
    isValidPushToken('fcm_example_token_abc123XYZ0987654321:APA91bHun4MxP5egoKMwt2KZFBaFUH'),
    true
  );
});

test('normalizePushPlatform constrains unknown platforms safely', () => {
  assert.equal(normalizePushPlatform('android'), 'android');
  assert.equal(normalizePushPlatform('IOS'), 'ios');
  assert.equal(normalizePushPlatform('web'), 'web');
  assert.equal(normalizePushPlatform('unknown-os'), 'android');
  assert.equal(normalizePushPlatform(undefined), 'android');
});

test('isNotificationAllowedByPrefs respects user opt-out settings', () => {
  const prefs = {
    pontosAcumulados: true,
    campanhas: false,
    lembreteValidade: false,
  };
  assert.equal(isNotificationAllowedByPrefs('pontos', prefs), true);
  assert.equal(isNotificationAllowedByPrefs('resgate', prefs), true);
  assert.equal(isNotificationAllowedByPrefs('bonus', prefs), false);
  assert.equal(isNotificationAllowedByPrefs('validade', prefs), false);
  assert.equal(isNotificationAllowedByPrefs('sistema', prefs), true);
  assert.equal(isNotificationAllowedByPrefs('bonus', null), true);
});

test('ANDROID_PUSH_CHANNEL matches manifest default channel id', () => {
  assert.equal(ANDROID_PUSH_CHANNEL.id, 'senhor_pao_geral');
});
