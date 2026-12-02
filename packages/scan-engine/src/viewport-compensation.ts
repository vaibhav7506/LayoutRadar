interface ViewportCompensationInput {
  targetViewportWidth: number;
  targetViewportHeight: number;
  currentViewportWidth: number;
  currentViewportHeight: number;
  currentOuterWidth: number;
  currentOuterHeight: number;
}

export function compensateOuterSize(input: ViewportCompensationInput): {
  width: number;
  height: number;
} {
  return {
    width: Math.max(
      240,
      input.currentOuterWidth + input.targetViewportWidth - input.currentViewportWidth,
    ),
    height: Math.max(
      320,
      input.currentOuterHeight + input.targetViewportHeight - input.currentViewportHeight,
    ),
  };
}
