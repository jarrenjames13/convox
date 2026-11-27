import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export type ButtonVariant = 'default' | 'secondary' | 'outline' | 'ghost';
export type ButtonSize = 'default' | 'small' | 'icon';

const buttonVariants = cva('button', {
  variants: {
    variant: {
      default: 'button--default',
      secondary: 'button--secondary',
      outline: 'button--outline',
      ghost: 'button--ghost',
    },
    size: {
      default: 'button--default-size',
      small: 'button--small',
      icon: 'button--icon',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
  className = '',
  variant = 'default',
  size = 'default',
  type = 'button',
  ...props
}, ref) {
  const classes = cn(buttonVariants({ variant, size }), className);

  return <button className={classes} ref={ref} type={type} {...props} />;
});
