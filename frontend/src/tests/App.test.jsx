import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { AuthProvider } from '../context/AuthContext';
import LandingPage from '../pages/LandingPage';
import LoginPage from '../pages/LoginPage';
import AdminLoginPage from '../pages/AdminLoginPage';
import RegisterPage from '../pages/RegisterPage';
import QuickPriceAlertForm from '../components/QuickPriceAlertForm';
import PriceAlertModal from '../components/PriceAlertModal';
import { formatDateTime, formatTime } from '../utils/formatters';

function renderWithProviders(ui) {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('FlySmart Frontend Components', () => {
  it('renders LandingPage hero and price alert engine spotlight', () => {
    renderWithProviders(<LandingPage />);
    expect(screen.getByText(/Never Overpay/i)).toBeInTheDocument();
    expect(screen.getByText(/Intelligent Price Alert Engine/i)).toBeInTheDocument();
    expect(screen.getByText(/Recently Detected Price Drops/i)).toBeInTheDocument();
  });

  it('validates same origin and destination in QuickPriceAlertForm', () => {
    renderWithProviders(<QuickPriceAlertForm />);
    const fromInput = screen.getByLabelText(/From/i);
    const toInput = screen.getByLabelText(/To/i);
    fireEvent.change(fromInput, { target: { value: 'MAA' } });
    fireEvent.change(toInput, { target: { value: 'MAA' } });

    const submitBtn = screen.getByRole('button', { name: /Create Price Alert/i });
    fireEvent.click(submitBtn);
    expect(
      screen.getByText(/Origin and destination airports cannot be the same/i)
    ).toBeInTheDocument();
  });

  it('renders PriceAlertModal with target price input', () => {
    renderWithProviders(<PriceAlertModal isOpen onClose={() => {}} />);
    expect(screen.getByText(/Track Flight Price/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Price Alert/i })).toBeInTheDocument();
  });

  it('renders LoginPage and RegisterPage without crashing', () => {
    renderWithProviders(<LoginPage />);
    expect(screen.getByText(/Sign in to FlySmart/i)).toBeInTheDocument();

    renderWithProviders(<RegisterPage />);
    expect(screen.getByText(/Create your FlySmart account/i)).toBeInTheDocument();
  });

  it('treats bare server ISO timestamps as UTC in formatDateTime while keeping flight local formatTime', () => {
    expect(formatDateTime('2026-12-14T12:29:10.688000')).toBe(
      formatDateTime('2026-12-14T12:29:10.688000Z')
    );
    expect(formatTime('2026-12-21T21:30:00')).toBe('21:30');
  });

  it('renders dedicated AdminLoginPage with password toggle and clean form (no OTP checkbox)', () => {
    renderWithProviders(<AdminLoginPage />);
    expect(screen.getByText(/FlySmart Admin Command Portal/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Authenticate Admin Access/i })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    const pwInput = screen.getByLabelText(/Admin Password/i);
    expect(pwInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(pwInput).toHaveAttribute('type', 'text');
  });

  it('renders clean LoginPage without manual OTP checkbox, admin link, or Google hint', () => {
    renderWithProviders(<LoginPage />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Open Admin Command Portal/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/GOOGLE_CLIENT_ID/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Sign In$/i })).toBeInTheDocument();
  });
});
