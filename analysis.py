import yfinance as yf
import pandas as pd
import numpy as np
from scipy.optimize import minimize
import requests_cache

# Cache calls for 1 hour to prevent rate limiting
requests_cache.install_cache('portfolio_cache', expire_after=3600)

import time
import random

def get_data(tickers):
    # retry logic parameters
    max_retries = 3
    base_delay = 2

    # appending S&P500 for beta usage if needed later, but focusing on user tickers for now
    data = pd.DataFrame()
    last_error = None
    
    for attempt in range(max_retries):
        try:
            data = yf.download(tickers, period="2y", interval="1d")
            
            # yfinance sometimes returns empty DataFrame without raising exception
            if not data.empty:
                break
        except Exception as e:
            last_error = e
            print(f"Attempt {attempt + 1} failed for {tickers}: {e}")
            
        if attempt < max_retries - 1:
            # Exponential backoff with jitter
            sleep_time = base_delay * (2 ** attempt) + random.uniform(0, 1)
            print(f"Retrying in {sleep_time:.2f} seconds...")
            time.sleep(sleep_time)
            
    # Handle yfinance auto_adjust=True default changes (Close is now adjusted)
    if not data.empty:
        if 'Adj Close' in data.columns:
            data = data['Adj Close']
        elif 'Close' in data.columns:
            data = data['Close']
        else:
            # Fallback for single level columns or different structures
            pass
            
    # Check if data is empty after all retries
    if data.empty:
        error_msg = f"No data found for tickers after {max_retries} attempts."
        if last_error:
            error_msg += f" Last error: {str(last_error)}"
        raise ValueError(error_msg)
        
    # If only one ticker, yf returns Series, we want DataFrame
    if len(tickers) == 1:
        data = pd.DataFrame(data)
        data.columns = tickers
        
    data = data.dropna()
    
    if data.empty:
        raise ValueError("Not enough overlapping data for these tickers.")
        
    return data

def calculate_portfolio_performance(weights, mean_returns, cov_matrix):
    returns = np.sum(mean_returns * weights) * 252
    std = np.sqrt(np.dot(weights.T, np.dot(cov_matrix, weights))) * np.sqrt(252)
    return returns, std

def safe_float(val):
    if pd.isna(val) or np.isinf(val):
        return 0.0
    return float(val)

def analyze_portfolio(tickers, weights, risk_free_rate=0.04):
    data = get_data(tickers)
    
    # Daily simple returns
    returns = data.pct_change()
    mean_returns = returns.mean()
    cov_matrix = returns.cov()
    
    # Portfolio performance
    port_return, port_std = calculate_portfolio_performance(np.array(weights), mean_returns, cov_matrix)
    
    # Handle division by zero
    if port_std == 0:
        sharpe_ratio = 0.0 
    else:
        sharpe_ratio = (port_return - risk_free_rate) / port_std
    
    # Correlation Matrix
    corr_matrix = returns.corr()
    
    # Format for easy JSON serialization
    corr_dict = corr_matrix.to_dict() # {ticker: {ticker: corr, ...}, ...}
    
    # Convert keys to string just in case
    safe_corr_dict = {}
    for k, v in corr_dict.items():
        # Sanitize values in inner dict
        safe_corr_dict[str(k)] = {str(ik): safe_float(iv) for ik, iv in v.items()}

    # Cumulative Returns Calculation for Chart
    # Fill NaN with 0 for cumulative calculation to avoid breaking
    daily_returns_clean = returns.fillna(0)
    portfolio_daily_returns = daily_returns_clean.dot(np.array(weights))
    cumulative_returns = (1 + portfolio_daily_returns).cumprod() - 1
    
    # Format dates as strings
    dates = [d.strftime('%Y-%m-%d') for d in cumulative_returns.index]
    cum_ret_values = [safe_float(v) for v in cumulative_returns.values]

    # Calculate Diversification Score (Average Off-Diagonal Correlation)
    unique_corrs = []
    tickers_list = list(corr_matrix.columns)
    for i in range(len(tickers_list)):
        for j in range(i + 1, len(tickers_list)):
            unique_corrs.append(corr_matrix.iloc[i, j])
            
    avg_corr = np.mean(unique_corrs) if unique_corrs else 0.0
    avg_corr = safe_float(avg_corr)

    # Determine Grade
    if avg_corr > 0.8:
        grade = "Crítico (Alta Correlação)"
        grade_color = "red"
    elif avg_corr > 0.5:
        grade = "Atenção (Correlação moderada)"
        grade_color = "orange"
    elif avg_corr > 0.2:
        grade = "Bom (Balanceada)"
        grade_color = "blue" # or standard success color
    else:
         grade = "Excelente (Baixa Correlação)"
         grade_color = "green"

    results = {
        "annualized_return": safe_float(port_return),
        "annualized_volatility": safe_float(port_std),
        "sharpe_ratio": safe_float(sharpe_ratio),
        "correlation_matrix": safe_corr_dict,
        "tickers": tickers,
        "cumulative_returns": cum_ret_values,
        "dates": dates,
        "correlation_score": avg_corr,
        "correlation_grade": grade,
        "correlation_grade_color": grade_color
    }
    
    return results

def neg_sharpe_ratio(weights, mean_returns, cov_matrix, risk_free_rate):
    p_ret, p_std = calculate_portfolio_performance(weights, mean_returns, cov_matrix)
    return - (p_ret - risk_free_rate) / p_std

def optimize_portfolio(tickers, risk_free_rate=0.04):
    data = get_data(tickers)
    returns = data.pct_change().dropna()
    mean_returns = returns.mean()
    cov_matrix = returns.cov()
    
    num_assets = len(tickers)
    args = (mean_returns, cov_matrix, risk_free_rate)
    
    # Constraints: Sum of weights = 1
    constraints = ({'type': 'eq', 'fun': lambda x: np.sum(x) - 1})
    
    # Bounds: 0 <= weight <= 1
    bounds = tuple((0.0, 1.0) for asset in range(num_assets))
    
    # Initial Guess: Equal weights
    init_guess = num_assets * [1. / num_assets,]
    
    result = minimize(neg_sharpe_ratio, init_guess, args=args,
                      method='SLSQP', bounds=bounds, constraints=constraints)
    
    optimized_weights_dict = {}
    optimized_weights_array = []
    
    if result.success:
        optimized_weights_array = result.x
        for i, ticker in enumerate(tickers):
            optimized_weights_dict[ticker] = float(result.x[i])
    else:
        # Fallback if optimization fails (shouldn't happen often)
        optimized_weights_array = np.array(init_guess)
        for i, ticker in enumerate(tickers):
            optimized_weights_dict[ticker] = float(init_guess[i])
            
    # Calculate performance of optimized portfolio
    opt_ret, opt_std = calculate_portfolio_performance(optimized_weights_array, mean_returns, cov_matrix)
    
    if opt_std == 0:
        opt_sharpe = 0.0
    else:
        opt_sharpe = (opt_ret - risk_free_rate) / opt_std
        
    # Cumulative Returns Calculation for Optimized Portfolio
    daily_returns_clean = returns.fillna(0)
    portfolio_daily_returns = daily_returns_clean.dot(optimized_weights_array)
    cumulative_returns = (1 + portfolio_daily_returns).cumprod() - 1
    
    dates = [d.strftime('%Y-%m-%d') for d in cumulative_returns.index]
    cum_ret_values = [safe_float(v) for v in cumulative_returns.values]
            
    return {
        "optimized_weights": optimized_weights_dict,
        "optimized_return": safe_float(opt_ret),
        "optimized_volatility": safe_float(opt_std),
        "optimized_sharpe": safe_float(opt_sharpe),
        "cumulative_returns": cum_ret_values,
        "dates": dates
    }
