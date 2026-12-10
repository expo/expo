import { CommonActions, DrawerRouter, StackRouter, TabRouter } from '..';
import * as core from '../core';
import * as commonActions from '../routers/CommonActions';
import { DrawerRouter as drawerRouter } from '../routers/DrawerRouter';
import { StackRouter as stackRouter } from '../routers/StackRouter';
import { TabRouter as tabRouter } from '../routers/TabRouter';

it('keeps router factories out of the shared core runtime exports', () => {
  expect(core).not.toHaveProperty('StackRouter');
  expect(core).not.toHaveProperty('TabRouter');
  expect(core).not.toHaveProperty('DrawerRouter');
});

it('exposes the same router factories and common actions from the compatibility entry', () => {
  expect(StackRouter).toBe(stackRouter);
  expect(TabRouter).toBe(tabRouter);
  expect(DrawerRouter).toBe(drawerRouter);
  expect(CommonActions.goBack).toBe(commonActions.goBack);
});
