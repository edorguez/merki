import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { Toast } from '../shared/Toast';
import { ProgressBar } from '../shared/ProgressBar';
import { theme } from '../../styles/theme';

describe('Toast', () => {
  let sequenceSpy: jest.SpyInstance;
  let stopFns: jest.Mock[];
  let startCallbacks: Array<(result: { finished: boolean }) => void>;

  beforeEach(() => {
    stopFns = [];
    startCallbacks = [];
    sequenceSpy = jest.spyOn(Animated, 'sequence').mockImplementation(() => {
      const stop = jest.fn();
      stopFns.push(stop);
      return {
        start: (cb?: (result: { finished: boolean }) => void) => {
          if (cb) startCallbacks.push(cb);
        },
        stop,
        reset: jest.fn(),
      };
    });
  });

  afterEach(() => {
    sequenceSpy.mockRestore();
  });

  it('immediately replaces visible toast on message change and stops previous animation', () => {
    const onDismiss = jest.fn();
    const { getByText, queryByText, rerender } = render(
      <Toast message="Primer aviso" onDismiss={onDismiss} />
    );

    expect(getByText('Primer aviso')).toBeTruthy();
    expect(sequenceSpy).toHaveBeenCalledTimes(1);

    rerender(<Toast message="Segundo aviso" onDismiss={onDismiss} />);

    expect(queryByText('Primer aviso')).toBeNull();
    expect(getByText('Segundo aviso')).toBeTruthy();
    expect(stopFns[0]).toHaveBeenCalledTimes(1);
    expect(sequenceSpy).toHaveBeenCalledTimes(2);

    // Interrupted animation callback ({ finished: false }) must NOT call onDismiss
    startCallbacks[0]({ finished: false });
    expect(onDismiss).not.toHaveBeenCalled();

    // Completed second animation calls onDismiss once
    startCallbacks[1]({ finished: true });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('does not restart or dismiss when parent re-renders with a new inline onDismiss', () => {
    const firstDismiss = jest.fn();
    const secondDismiss = jest.fn();

    const { rerender } = render(<Toast message="Guardado" onDismiss={firstDismiss} />);
    expect(sequenceSpy).toHaveBeenCalledTimes(1);

    rerender(<Toast message="Guardado" onDismiss={secondDismiss} />);

    // Effect must NOT re-run solely because onDismiss identity changed
    expect(sequenceSpy).toHaveBeenCalledTimes(1);
    expect(stopFns[0]).not.toHaveBeenCalled();

    // When animation finishes, it invokes the latest onDismiss ref
    startCallbacks[0]({ finished: true });
    expect(firstDismiss).not.toHaveBeenCalled();
    expect(secondDismiss).toHaveBeenCalledTimes(1);
  });

  it('stops animation on unmount', () => {
    const onDismiss = jest.fn();
    const { unmount } = render(<Toast message="Temporal" onDismiss={onDismiss} />);

    expect(stopFns[0]).not.toHaveBeenCalled();
    unmount();
    expect(stopFns[0]).toHaveBeenCalledTimes(1);
  });
});

describe('ProgressBar', () => {
  it('preserves default track backgroundColor when backgroundColor prop is omitted', () => {
    const { getByTestId } = render(<ProgressBar testID="progress-track" progress={50} />);

    const track = getByTestId('progress-track');
    const flatStyle = StyleSheet.flatten(track.props.style);
    expect(flatStyle.backgroundColor).toBe(theme.colors.surfaceContainer);
    expect(flatStyle.height).toBe(8);
  });

  it('applies custom backgroundColor when provided', () => {
    const { getByTestId } = render(
      <ProgressBar testID="progress-track" progress={75} backgroundColor="#123456" height={12} />
    );

    const track = getByTestId('progress-track');
    const flatStyle = StyleSheet.flatten(track.props.style);
    expect(flatStyle.backgroundColor).toBe('#123456');
    expect(flatStyle.height).toBe(12);
  });
});
