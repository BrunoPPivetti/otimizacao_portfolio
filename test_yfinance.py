
import yfinance as yf
import pandas as pd
import shutil
import os

def test_download():
    # Try just one robust ticker first
    ticker = "AAPL"
    print(f"Testing download for: {ticker}")
    
    try:
        data = yf.download(ticker, period="5d", interval="1d", progress=False)
        print("\nDownload finished.")
        print("Data shape:", data.shape)
        print("Columns type:", type(data.columns))
        print("Columns:", data.columns)
        if hasattr(data.columns, 'nlevels'):
            print("Levels:", data.columns.nlevels)
            
        print("\nHead:\n", data.head())
        
        if data.empty:
            print("\nWARNING: Data is empty!")
            
    except Exception as e:
        print(f"\nERROR: Download failed with exception: {e}")

    print("-" * 20)
    
    tickers = ["AAPL", "MSFT"]
    print(f"Testing download for: {tickers}")
    try:
        data = yf.download(tickers, period="5d", interval="1d", progress=False)
        print("\nDownload finished.")
        print("Data shape:", data.shape)
        print("Columns:", data.columns)
        
    except Exception as e:
        print(f"\nERROR: Download failed with exception: {e}")

if __name__ == "__main__":
    test_download()
