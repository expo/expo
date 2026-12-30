import { render } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { appendStackTitlePropsToOptions } from '../StackTitle';

describe(appendStackTitlePropsToOptions, () => {
  describe('title from children', () => {
    it('sets title from string children', () => {
      const result = appendStackTitlePropsToOptions({}, { children: 'Page Title' });
      expect(result.title).toBe('Page Title');
    });

    it('does not set headerTitle when not using asChild', () => {
      const result = appendStackTitlePropsToOptions({}, { children: 'Page Title' });
      expect(result.headerTitle).toBeUndefined();
    });

    it('sets title from array of string children', () => {
      const result = appendStackTitlePropsToOptions({}, { children: ['test ', '123'] });
      expect(result.title).toBe('test 123');
    });

    it('sets title from array of numbers children', () => {
      const result = appendStackTitlePropsToOptions({}, { children: ['test ', 123] });
      expect(result.title).toBe('test 123');
    });
  });

  describe('asChild', () => {
    it('sets headerTitle as function when asChild is true', async () => {
      const CustomTitle = <Text>Custom Title</Text>;
      const result = appendStackTitlePropsToOptions({}, { asChild: true, children: CustomTitle });
      expect(result.headerTitle).toBeDefined();
      expect(typeof result.headerTitle).toBe('function');

      if (typeof result.headerTitle !== 'function')
        throw new Error('headerTitle is not a function');

      expect(
        await (await render(<>{result.headerTitle({ children: '' })}</>)).getByText('Custom Title')
      ).toBeDefined();
    });
  });

  describe('asChild/children type mismatch warnings', () => {
    const consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    beforeEach(() => {
      consoleSpy.mockClear();
    });

    afterAll(() => {
      consoleSpy.mockRestore();
    });

    it('warns when asChild is true but children is string', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { asChild: true, children: 'String Title' }
      );

      expect(consoleSpy).toHaveBeenCalledWith(
        "Stack.Title (or the deprecated Stack.Screen.Title): 'asChild' expects a custom component as children, string received."
      );
      // Should reset titleOptions to empty
      expect(result.title).toBeUndefined();
      expect(result.headerTitle).toBeUndefined();
    });

    it('warns when asChild is false but children is component', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { asChild: false, children: <Text>Component</Text> }
      );

      expect(consoleSpy).toHaveBeenCalledWith(
        'Stack.Title (or the deprecated Stack.Screen.Title): Component passed without `asChild` enabled. In order to render a custom component as the title, set `asChild` to true.'
      );
      // Should reset titleOptions to empty
      expect(result.title).toBeUndefined();
      expect(result.headerTitle).toBeUndefined();
    });

    it('warns when asChild is not set but children is component', () => {
      const result = appendStackTitlePropsToOptions({}, { children: <Text>Component</Text> });

      expect(consoleSpy).toHaveBeenCalledWith(
        'Stack.Title (or the deprecated Stack.Screen.Title): Component passed without `asChild` enabled. In order to render a custom component as the title, set `asChild` to true.'
      );
      // Should reset titleOptions to empty
      expect(result.title).toBeUndefined();
      expect(result.headerTitle).toBeUndefined();
    });

    it('does not warn for valid combinations', () => {
      appendStackTitlePropsToOptions({}, { children: 'String Title' });
      appendStackTitlePropsToOptions({}, { asChild: true, children: <Text>Component</Text> });

      expect(consoleSpy).not.toHaveBeenCalled();
    });
  });

  describe('large prop', () => {
    it.each([true, false, undefined])('sets headerLargeTitle to %s when large is %s', (large) => {
      const result = appendStackTitlePropsToOptions({}, { large, children: 'Title' });
      expect(result.headerLargeTitle).toBe(large);
    });
  });

  describe('style prop', () => {
    it('converts fontWeight number to string', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', style: { fontWeight: 700 as unknown as '700' } }
      );
      const flattenedStyle = StyleSheet.flatten(result.headerTitleStyle);
      expect(flattenedStyle?.fontWeight).toBe('700');
    });

    it('keeps fontWeight string as is', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', style: { fontWeight: 'bold' } }
      );
      const flattenedStyle = StyleSheet.flatten(result.headerTitleStyle);
      expect(flattenedStyle?.fontWeight).toBe('bold');
    });

    it('passes through other style properties', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', style: { fontSize: 18, fontFamily: 'Helvetica', letterSpacing: -0.5 } }
      );
      expect(result.headerTitleStyle).toMatchObject({
        fontSize: 18,
        fontFamily: 'Helvetica',
        letterSpacing: -0.5,
      });
    });

    it.each(['center', 'left'] as const)('sets headerTitleAlign to %s from textAlign', (align) => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', style: { textAlign: align } }
      );
      expect(result.headerTitleAlign).toBe(align);
    });

    it('does not clear headerTitleAlign from options when style omits textAlign', () => {
      const result = appendStackTitlePropsToOptions(
        { headerTitleAlign: 'center' },
        { children: 'Title', style: { fontSize: 18 } }
      );
      expect(result.headerTitleAlign).toBe('center');
    });

    it('does not clear headerTitleAlign from options when style prop is omitted', () => {
      const result = appendStackTitlePropsToOptions(
        { headerTitleAlign: 'center' },
        { children: 'Title' }
      );
      expect(result.headerTitleAlign).toBe('center');
    });

    it('applies explicit textAlign over inherited headerTitleAlign', () => {
      const result = appendStackTitlePropsToOptions(
        { headerTitleAlign: 'center' },
        { children: 'Title', style: { textAlign: 'left' } }
      );
      expect(result.headerTitleAlign).toBe('left');
    });
  });

  describe('largeStyle prop', () => {
    it('converts fontWeight number to string for large style', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', largeStyle: { fontWeight: 600 as unknown as '600' } }
      );
      const flattenedStyle = StyleSheet.flatten(result.headerLargeTitleStyle);
      expect(flattenedStyle?.fontWeight).toBe('600');
    });

    it('keeps fontWeight string as is for large style', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', largeStyle: { fontWeight: 'semibold' } }
      );
      const flattenedStyle = StyleSheet.flatten(result.headerLargeTitleStyle);
      expect(flattenedStyle?.fontWeight).toBe('semibold');
    });

    it('passes through other large style properties', () => {
      const result = appendStackTitlePropsToOptions(
        {},
        { children: 'Title', largeStyle: { fontSize: 34, color: 'black', letterSpacing: -0.9 } }
      );
      expect(result.headerLargeTitleStyle).toMatchObject({
        fontSize: 34,
        color: 'black',
        letterSpacing: -0.9,
      });
    });
  });

  describe('options merging', () => {
    it('merges with existing options', () => {
      const existingOptions = { headerShown: true, headerStyle: { backgroundColor: 'white' } };
      const result = appendStackTitlePropsToOptions(existingOptions, { children: 'Title' });
      expect(result.headerShown).toBe(true);
      expect(result.headerStyle).toEqual({ backgroundColor: 'white' });
      expect(result.title).toBe('Title');
    });

    it('overwrites conflicting options', () => {
      const existingOptions = { title: 'Old Title' };
      const result = appendStackTitlePropsToOptions(existingOptions, {
        children: 'New Title',
      });
      expect(result.title).toBe('New Title');
    });
  });
});
