import React from 'react';
import {
  DollarSign,
  Euro,
  IndianRupee,
  JapaneseYen,
  PoundSterling,
} from 'lucide-react';
import { CurrencyCode } from '../types';

interface CurrencyIconProps {
  currency: CurrencyCode;
  className?: string;
}

export const CurrencyIcon: React.FC<CurrencyIconProps> = ({
  currency,
  className = 'w-5 h-5',
}) => {
  switch (currency) {
    case 'INR':
      return <IndianRupee className={className} />;
    case 'USD':
      return <DollarSign className={className} />;
    case 'EUR':
      return <Euro className={className} />;
    case 'GBP':
      return <PoundSterling className={className} />;
    case 'JPY':
      return <JapaneseYen className={className} />;
    case 'THB':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M11 3v18" />
          <path d="M7 6h6a3.5 3.5 0 0 1 0 7H7" />
          <path d="M7 13h7a3.5 3.5 0 0 1 0 7H7" />
          <path d="M7 6v14" />
        </svg>
      );
    case 'AED':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M7 5h5.5a6.5 6.5 0 0 1 0 13H7V5Z" />
          <path d="M5 10h13" />
          <path d="M5 14h13" />
        </svg>
      );
    case 'SGD':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M9.5 8.5c0-1.4-1.2-2.5-2.8-2.5S4 7.1 4 8.5c0 2.5 5.5 2 5.5 5 0 1.4-1.2 2.5-2.8 2.5S4 14.9 4 13.5" />
          <path d="M16.5 4v16" />
          <path d="M19.5 8.5c0-1.4-1.3-2.5-3-2.5s-3 1.1-3 2.5c0 2.3 6 1.8 6 4.8 0 1.4-1.3 2.7-3 2.7s-3-1.1-3-2.5" />
        </svg>
      );
    default:
      return <IndianRupee className={className} />;
  }
};
