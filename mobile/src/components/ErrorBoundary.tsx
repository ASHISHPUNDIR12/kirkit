import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import PrimaryButton from './PrimaryButton';
import { reportError } from '../services/crashReporter';
import { ui } from '../theme/theme';

type Props = { children: ReactNode };
type State = { hasError: boolean };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, {
      boundary: 'root',
      hasComponentStack: Boolean(info.componentStack),
    });
  }

  private reset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={[ui.screen, { justifyContent: 'center', padding: 24 }]}>
          <StatusBar style="dark" />
          <Text style={[ui.title, { marginBottom: 14 }]}>Something went wrong.</Text>
          <Text accessibilityRole="alert" style={ui.error}>
            Kirkit ran into an unexpected error. Your saved matches on this device are safe.
          </Text>
          <PrimaryButton title="Try again" onPress={this.reset} />
        </View>
      );
    }
    return this.props.children;
  }
}
