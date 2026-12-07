import { test, type Locator } from "@playwright/test";

/** Press a control as the device would: a tap on a touch screen, a click with a mouse. */
export const press = (control: Locator) =>
  test.info().project.use.hasTouch ? control.tap() : control.click();
