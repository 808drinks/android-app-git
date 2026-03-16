import { registerRootComponent } from 'expo';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { updateWidget } from './WidgetTaskHandler';

import App from './App';



// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);

// Register the headless React Native task so the widget can update in the background
registerWidgetTaskHandler(updateWidget);
