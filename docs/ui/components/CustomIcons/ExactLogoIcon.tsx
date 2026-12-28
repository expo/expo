import { mergeClasses } from '@expo/styleguide';
import type { HTMLAttributes } from 'react';

export const ExactLogoIcon = ({ className, ...rest }: HTMLAttributes<SVGSVGElement>) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    className={mergeClasses('icon-md text-icon-default', className)}
    {...rest}>
    <path d="M32 32H0V0H32V32ZM2.53223 29.4678H14.7334V2.53223H2.53223V29.4678ZM17.2666 29.4678H29.4678V17.2666H17.2666V29.4678ZM17.2666 14.7334H22.1006V2.53223H17.2666V14.7334ZM24.6328 9.89941V14.7334H29.4678V9.89941H24.6328ZM24.6328 7.36719H29.4678V2.53223H24.6328V7.36719Z" />
  </svg>
);
